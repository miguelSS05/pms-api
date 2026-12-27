import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError } from '../../core/errors';
import { buildPaginationLinks, HateoasLinks } from '../../core/hateoas';
import { buildPaginatedResponse, PaginationQueryDto } from '../../core/validation';
import {
  CreateRoomDto,
  PaginatedRoomsResource,
  PaginatedRoomsV2Resource,
  RoomRecord,
  RoomResource,
  RoomStatus,
  RoomV2Resource,
  UpdateRoomStatusDto,
} from './rooms.dto';
import { RoomsRepository } from './rooms.repository';

const DEFAULT_TAX_RATE = 0.16;

function roundCurrency(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Construye affordances HATEOAS dinámicos según la máquina de estados de la habitación:
 * - AVAILABLE   -> incluye enlace 'book' (POST /api/v1/bookings)
 * - OCCUPIED    -> incluye enlace 'checkout' (POST /api/v1/rooms/:id/checkout)
 * - MAINTENANCE -> omite 'book' e incluye 'complete_maintenance' (POST /api/v1/rooms/:id/maintenance/complete)
 */
export function buildRoomLinks(room: RoomRecord, version: 'v1' | 'v2' = 'v1'): HateoasLinks {
  const baseCollection = `/api/${version}/rooms`;
  const links: HateoasLinks = {
    self: {
      href: `${baseCollection}/${room.id}`,
      method: 'GET',
      title: 'Detalle de la habitación',
    },
    collection: {
      href: baseCollection,
      method: 'GET',
      title: 'Listado de habitaciones',
    },
    update_status: {
      href: `/api/v1/rooms/${room.id}/status`,
      method: 'PATCH',
      title: 'Actualizar estado operativo de la habitación',
    },
  };

  if (room.status === RoomStatus.AVAILABLE) {
    links['book'] = {
      href: '/api/v1/bookings',
      method: 'POST',
      title: 'Crear reserva para esta habitación',
    };
  } else if (room.status === RoomStatus.OCCUPIED) {
    links['checkout'] = {
      href: `/api/v1/rooms/${room.id}/checkout`,
      method: 'POST',
      title: 'Realizar check-out y liberar habitación',
    };
  } else if (room.status === RoomStatus.MAINTENANCE) {
    links['complete_maintenance'] = {
      href: `/api/v1/rooms/${room.id}/maintenance/complete`,
      method: 'POST',
      title: 'Finalizar mantenimiento y habilitar habitación',
    };
  }

  return links;
}

export class RoomsService {
  constructor(private readonly repository: RoomsRepository) {}

  public createRoom(dto: CreateRoomDto, actorId?: string): RoomResource {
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

    return this.toRoomResource(this.repository.save(room));
  }

  public listRooms(query: PaginationQueryDto): PaginatedRoomsResource {
    const activeRooms = this.repository.findAllActive();
    const paginated = buildPaginatedResponse(activeRooms, query.page, query.limit);

    return {
      data: paginated.data.map((room) => this.toRoomResource(room)),
      meta: paginated.meta,
      _links: buildPaginationLinks({
        basePath: '/api/v1/rooms',
        page: paginated.meta.page,
        limit: paginated.meta.limit,
        totalPages: paginated.meta.totalPages,
      }),
    };
  }

  public listRoomsV2(query: PaginationQueryDto): PaginatedRoomsV2Resource {
    const activeRooms = this.repository.findAllActive();
    const paginated = buildPaginatedResponse(activeRooms, query.page, query.limit);

    return {
      data: paginated.data.map((room) => this.toRoomV2Resource(room)),
      meta: paginated.meta,
      _links: buildPaginationLinks({
        basePath: '/api/v2/rooms',
        page: paginated.meta.page,
        limit: paginated.meta.limit,
        totalPages: paginated.meta.totalPages,
      }),
    };
  }

  public getRoomById(id: string): RoomResource {
    return this.toRoomResource(this.findActiveOrThrow(id));
  }

  public updateRoomStatus(
    id: string,
    dto: UpdateRoomStatusDto,
    actorId?: string,
  ): RoomResource {
    const existing = this.findActiveOrThrow(id);
    const updated: RoomRecord = {
      ...existing,
      status: dto.status,
      updatedBy: actorId ?? existing.updatedBy,
      updatedAt: new Date().toISOString(),
    };

    return this.toRoomResource(this.repository.save(updated));
  }

  public checkoutRoom(id: string, actorId?: string): RoomResource {
    const existing = this.findActiveOrThrow(id);
    if (existing.status !== RoomStatus.OCCUPIED) {
      throw new ConflictError(
        `No se puede ejecutar check-out en una habitación con estado '${existing.status}'.`,
      );
    }

    const updated: RoomRecord = {
      ...existing,
      status: RoomStatus.AVAILABLE,
      updatedBy: actorId ?? existing.updatedBy,
      updatedAt: new Date().toISOString(),
    };

    return this.toRoomResource(this.repository.save(updated));
  }

  public completeMaintenance(id: string, actorId?: string): RoomResource {
    const existing = this.findActiveOrThrow(id);
    if (existing.status !== RoomStatus.MAINTENANCE) {
      throw new ConflictError(
        `La habitación no se encuentra en mantenimiento (estado actual: '${existing.status}').`,
      );
    }

    const updated: RoomRecord = {
      ...existing,
      status: RoomStatus.AVAILABLE,
      updatedBy: actorId ?? existing.updatedBy,
      updatedAt: new Date().toISOString(),
    };

    return this.toRoomResource(this.repository.save(updated));
  }

  private findActiveOrThrow(id: string): RoomRecord {
    const room = this.repository.findById(id);
    if (!room || !room.isActive) {
      throw new NotFoundError(`Room with id '${id}' was not found.`);
    }
    return room;
  }

  private toRoomResource(room: RoomRecord): RoomResource {
    return {
      ...room,
      _links: buildRoomLinks(room, 'v1'),
    };
  }

  private toRoomV2Resource(room: RoomRecord): RoomV2Resource {
    const baseAmount = roundCurrency(room.pricePerNight);
    const taxAmount = roundCurrency(baseAmount * DEFAULT_TAX_RATE);
    const totalAmount = roundCurrency(baseAmount + taxAmount);

    return {
      id: room.id,
      hotelId: room.hotelId,
      number: room.number,
      type: room.type,
      floor: room.floor,
      capacity: room.capacity,
      status: room.status,
      pricing: {
        currency: 'USD',
        baseAmount,
        taxRate: DEFAULT_TAX_RATE,
        taxAmount,
        totalAmount,
      },
      updatedBy: room.updatedBy,
      isActive: room.isActive,
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
      _links: buildRoomLinks(room, 'v2'),
    };
  }
}
