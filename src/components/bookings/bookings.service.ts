import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError } from '../../core/errors';
import { buildPaginationLinks, HateoasLinks } from '../../core/hateoas';
import { buildPaginatedResponse, PaginationQueryDto } from '../../core/validation';
import { BookingEmailDispatcher } from '../../queues';
import {
  BookingRecord,
  BookingResource,
  BookingStatus,
  CreateBookingDto,
  PaginatedBookingsResource,
  ProcessPaymentDto,
} from './bookings.dto';
import { BookingsRepository } from './bookings.repository';

/**
 * Construye affordances HATEOAS dinámicos según la máquina de estados de una reserva:
 * - CONFIRMED            -> incluye 'cancel' (DELETE) y 'process_payment' (POST)
 * - CANCELLED / COMPLETED -> omite dinámicamente 'cancel' y 'process_payment'
 */
export function buildBookingLinks(booking: BookingRecord): HateoasLinks {
  const links: HateoasLinks = {
    self: {
      href: `/api/v1/bookings/${booking.id}`,
      method: 'GET',
      title: 'Detalle de la reserva',
    },
    room: {
      href: `/api/v1/rooms/${booking.roomId}`,
      method: 'GET',
      title: 'Habitación reservada',
    },
    collection: {
      href: '/api/v1/bookings',
      method: 'GET',
      title: 'Listado de reservas',
    },
  };

  if (booking.guestId) {
    links['guest'] = {
      href: `/api/v1/guests/${booking.guestId}`,
      method: 'GET',
      title: 'Perfil del huésped',
    };
  }

  if (booking.status === BookingStatus.CONFIRMED) {
    links['cancel'] = {
      href: `/api/v1/bookings/${booking.id}`,
      method: 'DELETE',
      title: 'Cancelar esta reserva',
    };
    links['process_payment'] = {
      href: `/api/v1/bookings/${booking.id}/payment`,
      method: 'POST',
      title: 'Procesar pago y completar reserva',
    };
  }

  return links;
}

export class BookingsService {
  constructor(
    private readonly repository: BookingsRepository,
    private readonly emailDispatcher?: BookingEmailDispatcher,
  ) {}

  public createBooking(dto: CreateBookingDto, actorId?: string): BookingResource {
    const now = new Date().toISOString();
    const booking: BookingRecord = {
      id: randomUUID(),
      hotelId: dto.hotelId,
      roomId: dto.roomId,
      guestId: dto.guestId ?? null,
      guestName: dto.guestName,
      guestEmail: dto.guestEmail,
      guestsCount: dto.guestsCount,
      checkInDate: dto.checkInDate.toISOString(),
      checkOutDate: dto.checkOutDate.toISOString(),
      totalAmount: dto.totalAmount,
      status: BookingStatus.CONFIRMED,
      paymentReference: null,
      paidAt: null,
      createdBy: actorId ?? null,
      createdAt: now,
      updatedAt: now,
    };

    const saved = this.repository.save(booking);

    // Despacho asíncrono no bloqueante hacia emailQueue (garantiza respuesta HTTP < 30 ms)
    if (this.emailDispatcher) {
      void this.emailDispatcher
        .enqueueBookingConfirmationEmail({
          bookingId: saved.id,
          hotelName: 'PMS Grand Hotel',
          guestName: saved.guestName,
          guestEmail: saved.guestEmail,
          roomNumber: saved.roomId.slice(-3).toUpperCase(),
          checkInDate: saved.checkInDate,
          checkOutDate: saved.checkOutDate,
          totalAmount: saved.totalAmount,
          currency: 'USD',
        })
        .catch((error: unknown) => {
          console.error(
            `[BookingsService] Asynchronous email enqueue failed for booking '${saved.id}':`,
            error,
          );
        });
    }

    return this.toResource(saved);
  }

  public listBookings(query: PaginationQueryDto): PaginatedBookingsResource {
    const all = this.repository.findAll();
    const paginated = buildPaginatedResponse(all, query.page, query.limit);

    return {
      data: paginated.data.map((item) => this.toResource(item)),
      meta: paginated.meta,
      _links: buildPaginationLinks({
        basePath: '/api/v1/bookings',
        page: paginated.meta.page,
        limit: paginated.meta.limit,
        totalPages: paginated.meta.totalPages,
      }),
    };
  }

  public getBookingById(id: string): BookingResource {
    return this.toResource(this.findOrThrow(id));
  }

  public cancelBooking(id: string): BookingResource {
    const existing = this.findOrThrow(id);
    if (existing.status !== BookingStatus.CONFIRMED) {
      throw new ConflictError(
        `No es posible cancelar una reserva en estado '${existing.status}'.`,
      );
    }

    const updated: BookingRecord = {
      ...existing,
      status: BookingStatus.CANCELLED,
      updatedAt: new Date().toISOString(),
    };

    return this.toResource(this.repository.save(updated));
  }

  public processPayment(id: string, dto: ProcessPaymentDto): BookingResource {
    const existing = this.findOrThrow(id);
    if (existing.status !== BookingStatus.CONFIRMED) {
      throw new ConflictError(
        `No es posible procesar pago de una reserva en estado '${existing.status}'.`,
      );
    }

    const now = new Date().toISOString();
    const updated: BookingRecord = {
      ...existing,
      status: BookingStatus.COMPLETED,
      paymentReference: `${dto.method}:${dto.reference}`,
      paidAt: now,
      updatedAt: now,
    };

    return this.toResource(this.repository.save(updated));
  }

  private findOrThrow(id: string): BookingRecord {
    const found = this.repository.findById(id);
    if (!found) {
      throw new NotFoundError(`Booking with id '${id}' was not found.`);
    }
    return found;
  }

  private toResource(booking: BookingRecord): BookingResource {
    return {
      ...booking,
      _links: buildBookingLinks(booking),
    };
  }
}
