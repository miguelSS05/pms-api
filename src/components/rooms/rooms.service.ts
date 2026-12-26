import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError } from '../../core/errors';
import {
  buildPaginatedResponse,
  PaginatedResponse,
  PaginationQueryDto,
} from '../../core/validation';
import {
  CreateRoomDto,
  RoomRecord,
  RoomStatus,
  UpdateRoomStatusDto,
} from './rooms.dto';
import { RoomsRepository } from './rooms.repository';

export class RoomsService {
  constructor(private readonly repository: RoomsRepository) {}

  public createRoom(dto: CreateRoomDto, actorId?: string): RoomRecord {
    const existing = this.repository.findActiveByNumber(dto.number);
    if (existing) {
      throw new ConflictError(`Room number '${dto.number}' already exists.`);
    }

    const now = new Date().toISOString();
    const room: RoomRecord = {
      id: randomUUID(),
      hotelId: dto.hotelId,
      number: dto.number,
      type: dto.type,
      floor: dto.floor,
      capacity: dto.capacity,
      pricePerNight: dto.pricePerNight,
      status: dto.status ?? RoomStatus.AVAILABLE,
      updatedBy: actorId ?? null,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    return this.repository.save(room);
  }

  public listRooms(query: PaginationQueryDto): PaginatedResponse<RoomRecord> {
    const activeRooms = this.repository.findAllActive();
    return buildPaginatedResponse(activeRooms, query.page, query.limit);
  }

  public getRoomById(id: string): RoomRecord {
    return this.findActiveOrThrow(id);
  }

  public updateRoomStatus(
    id: string,
    dto: UpdateRoomStatusDto,
    actorId?: string,
  ): RoomRecord {
    const existing = this.findActiveOrThrow(id);
    const updated: RoomRecord = {
      ...existing,
      status: dto.status,
      updatedBy: actorId ?? existing.updatedBy,
      updatedAt: new Date().toISOString(),
    };

    return this.repository.save(updated);
  }

  private findActiveOrThrow(id: string): RoomRecord {
    const room = this.repository.findById(id);
    if (!room || !room.isActive) {
      throw new NotFoundError(`Room with id '${id}' was not found.`);
    }
    return room;
  }
}
