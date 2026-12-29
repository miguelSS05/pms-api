import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError, ValidationError } from '../../core/errors';
import { buildPaginationLinks, HateoasLinks } from '../../core/hateoas';
import { buildPaginatedResponse, PaginationQueryDto } from '../../core/validation';
import { WebSocketGateway } from '../../gateways';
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

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const DEFAULT_TAX_RATE = 0.16;
const LONG_STAY_NIGHTS_THRESHOLD = 7;
const LONG_STAY_DISCOUNT_RATE = 0.1;

export interface RateCalculationOptions {
  taxRate?: number;
  guestsCount?: number;
  extraGuestFeePerNight?: number;
}

export interface RateCalculationResult {
  nights: number;
  nightlyRate: number;
  subtotal: number;
  extraGuestCharge: number;
  discount: number;
  taxAmount: number;
  totalAmount: number;
}

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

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

  /**
   * Valida las fechas de check-in y check-out, garantizando fechas válidas y que
   * checkOutDate sea estrictamente posterior a checkInDate. Retorna el número de noches.
   */
  public validateStayDates(checkInDate: Date, checkOutDate: Date): number {
    const startMs = checkInDate.getTime();
    const endMs = checkOutDate.getTime();

    if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
      throw new ValidationError('Las fechas de check-in y check-out deben ser válidas.', [
        {
          field: 'checkInDate',
          code: 'invalid_date',
          message: 'Las fechas de check-in y check-out deben ser válidas.',
        },
      ]);
    }

    if (endMs <= startMs) {
      throw new ValidationError(
        'La fecha de check-out debe ser estrictamente posterior a la fecha de check-in.',
        [
          {
            field: 'checkOutDate',
            code: 'invalid_date_range',
            message:
              'La fecha de check-out debe ser estrictamente posterior a la fecha de check-in.',
          },
        ],
      );
    }

    return Math.max(1, Math.ceil((endMs - startMs) / MS_PER_DAY));
  }

  /**
   * Calcula el desglose tarifario de la estancia: noches, subtotal, cargo por huéspedes
   * adicionales (> 2), descuento por estancia prolongada (>= 7 noches, 10%) e IVA (16%).
   */
  public calculateRate(
    checkInDate: Date,
    checkOutDate: Date,
    nightlyRate: number,
    options: RateCalculationOptions = {},
  ): RateCalculationResult {
    if (!Number.isFinite(nightlyRate) || nightlyRate <= 0) {
      throw new ValidationError(
        'La tarifa por noche debe ser un número finito mayor a cero.',
        [
          {
            field: 'nightlyRate',
            code: 'invalid_rate',
            message: 'La tarifa por noche debe ser un número finito mayor a cero.',
          },
        ],
      );
    }

    const nights = this.validateStayDates(checkInDate, checkOutDate);
    const taxRate = options.taxRate ?? DEFAULT_TAX_RATE;
    const guestsCount = options.guestsCount ?? 1;
    const extraGuestFeePerNight = options.extraGuestFeePerNight ?? 25;

    const subtotal = roundCurrency(nights * nightlyRate);
    const extraGuests = Math.max(0, guestsCount - 2);
    const extraGuestCharge = roundCurrency(extraGuests * extraGuestFeePerNight * nights);
    const grossAmount = subtotal + extraGuestCharge;
    const discount =
      nights >= LONG_STAY_NIGHTS_THRESHOLD
        ? roundCurrency(grossAmount * LONG_STAY_DISCOUNT_RATE)
        : 0;
    const taxableBase = roundCurrency(grossAmount - discount);
    const taxAmount = roundCurrency(taxableBase * taxRate);
    const totalAmount = roundCurrency(taxableBase + taxAmount);

    return {
      nights,
      nightlyRate,
      subtotal,
      extraGuestCharge,
      discount,
      taxAmount,
      totalAmount,
    };
  }

  /**
   * Consulta al repositorio (Test Boundary desacoplado) si la habitación cuenta con
   * disponibilidad sin traslapes para el rango [checkInDate, checkOutDate).
   */
  public async checkRoomAvailability(
    roomId: string,
    checkInDate: Date,
    checkOutDate: Date,
  ): Promise<boolean> {
    this.validateStayDates(checkInDate, checkOutDate);
    const overlapping = await this.repository.findOverlappingBookings(
      roomId,
      checkInDate,
      checkOutDate,
    );
    return overlapping.length === 0;
  }

  /**
   * Caso de uso asíncrono completo de reserva: valida fechas, verifica disponibilidad,
   * calcula tarifa (si se proporciona nightlyRate) y persiste vía repository.create().
   */
  public async reserveRoom(
    dto: CreateBookingDto,
    nightlyRate?: number,
    actorId?: string,
  ): Promise<BookingResource> {
    this.validateStayDates(dto.checkInDate, dto.checkOutDate);

    const available = await this.checkRoomAvailability(
      dto.roomId,
      dto.checkInDate,
      dto.checkOutDate,
    );
    if (!available) {
      throw new ConflictError(
        `La habitación '${dto.roomId}' no está disponible en el rango de fechas solicitado.`,
      );
    }

    const totalAmount =
      nightlyRate !== undefined
        ? this.calculateRate(dto.checkInDate, dto.checkOutDate, nightlyRate, {
            guestsCount: dto.guestsCount,
          }).totalAmount
        : dto.totalAmount;

    const booking = this.buildBookingRecord({ ...dto, totalAmount }, actorId);
    const saved = await this.repository.create(booking);
    this.dispatchConfirmationEmail(saved);

    return this.toResource(saved);
  }

  public createBooking(dto: CreateBookingDto, actorId?: string): BookingResource {
    this.validateStayDates(dto.checkInDate, dto.checkOutDate);
    const booking = this.buildBookingRecord(dto, actorId);
    const saved = this.repository.save(booking);
    this.dispatchConfirmationEmail(saved);
    return this.toResource(saved);
  }

  private buildBookingRecord(dto: CreateBookingDto, actorId?: string): BookingRecord {
    const now = new Date().toISOString();
    return {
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
  }

  private dispatchConfirmationEmail(saved: BookingRecord): void {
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

    const resource = this.toResource(this.repository.save(updated));
    WebSocketGateway.getInstance().broadcast('appointment_updated', resource);
    return resource;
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

    const resource = this.toResource(this.repository.save(updated));
    WebSocketGateway.getInstance().broadcast('appointment_updated', resource);
    return resource;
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
