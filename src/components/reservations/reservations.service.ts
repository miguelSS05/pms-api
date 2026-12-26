import { randomUUID } from 'node:crypto';
import {
  buildPaginatedResponse,
  PaginatedResponse,
  PaginationQueryDto,
} from '../../core/validation';
import {
  CreateReservationDto,
  ReservationRecord,
  ReservationStatus,
} from './reservations.dto';
import { ReservationsRepository } from './reservations.repository';

export class ReservationsService {
  constructor(private readonly repository: ReservationsRepository) {}

  public createReservation(
    dto: CreateReservationDto,
    actorId?: string,
  ): ReservationRecord {
    const now = new Date().toISOString();
    const reservation: ReservationRecord = {
      id: randomUUID(),
      hotelId: dto.hotelId,
      roomId: dto.roomId,
      guestName: dto.guestName,
      guestEmail: dto.guestEmail,
      guestsCount: dto.guestsCount,
      checkInDate: dto.checkInDate.toISOString(),
      checkOutDate: dto.checkOutDate.toISOString(),
      status: ReservationStatus.CONFIRMED,
      createdBy: actorId ?? null,
      createdAt: now,
      updatedAt: now,
    };

    return this.repository.save(reservation);
  }

  public listReservations(
    query: PaginationQueryDto,
  ): PaginatedResponse<ReservationRecord> {
    const all = this.repository.findAll();
    return buildPaginatedResponse(all, query.page, query.limit);
  }
}
