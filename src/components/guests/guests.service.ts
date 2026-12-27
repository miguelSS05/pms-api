import { randomUUID } from 'node:crypto';
import { ConflictError, NotFoundError } from '../../core/errors';
import { buildPaginationLinks, HateoasLinks } from '../../core/hateoas';
import { buildPaginatedResponse, PaginationQueryDto } from '../../core/validation';
import {
  CreateGuestDto,
  GuestRecord,
  GuestResource,
  PaginatedGuestsResource,
  UpdateGuestDto,
} from './guests.dto';
import { GuestsRepository } from './guests.repository';

export function buildGuestLinks(guest: GuestRecord): HateoasLinks {
  return {
    self: {
      href: `/api/v1/guests/${guest.id}`,
      method: 'GET',
      title: 'Perfil del huésped',
    },
    collection: {
      href: '/api/v1/guests',
      method: 'GET',
      title: 'Listado de huéspedes',
    },
    update: {
      href: `/api/v1/guests/${guest.id}`,
      method: 'PUT',
      title: 'Actualizar datos del huésped',
    },
    delete: {
      href: `/api/v1/guests/${guest.id}`,
      method: 'DELETE',
      title: 'Desactivar perfil del huésped',
    },
    create_booking: {
      href: '/api/v1/bookings',
      method: 'POST',
      title: 'Crear reserva para este huésped',
    },
  };
}

export class GuestsService {
  constructor(private readonly repository: GuestsRepository) {}

  public createGuest(dto: CreateGuestDto): GuestResource {
    const existing = this.repository.findActiveByEmail(dto.email);
    if (existing) {
      throw new ConflictError(`Guest with email '${dto.email}' already exists.`);
    }

    const now = new Date().toISOString();
    const guest: GuestRecord = {
      id: randomUUID(),
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      phone: dto.phone ?? null,
      documentId: dto.documentId,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    return this.toResource(this.repository.save(guest));
  }

  public listGuests(query: PaginationQueryDto): PaginatedGuestsResource {
    const active = this.repository.findAllActive();
    const paginated = buildPaginatedResponse(active, query.page, query.limit);

    return {
      data: paginated.data.map((item) => this.toResource(item)),
      meta: paginated.meta,
      _links: buildPaginationLinks({
        basePath: '/api/v1/guests',
        page: paginated.meta.page,
        limit: paginated.meta.limit,
        totalPages: paginated.meta.totalPages,
      }),
    };
  }

  public getGuestById(id: string): GuestResource {
    return this.toResource(this.findActiveOrThrow(id));
  }

  public updateGuest(id: string, dto: UpdateGuestDto): GuestResource {
    const existing = this.findActiveOrThrow(id);
    const emailOwner = this.repository.findActiveByEmail(dto.email);
    if (emailOwner && emailOwner.id !== existing.id) {
      throw new ConflictError(`Guest with email '${dto.email}' already exists.`);
    }

    const updated: GuestRecord = {
      ...existing,
      firstName: dto.firstName,
      lastName: dto.lastName,
      email: dto.email,
      phone: dto.phone ?? null,
      documentId: dto.documentId,
      updatedAt: new Date().toISOString(),
    };

    return this.toResource(this.repository.save(updated));
  }

  public softDeleteGuest(id: string): GuestResource {
    const existing = this.findActiveOrThrow(id);
    const deleted: GuestRecord = {
      ...existing,
      isActive: false,
      updatedAt: new Date().toISOString(),
    };

    return this.toResource(this.repository.save(deleted));
  }

  private findActiveOrThrow(id: string): GuestRecord {
    const found = this.repository.findById(id);
    if (!found || !found.isActive) {
      throw new NotFoundError(`Guest with id '${id}' was not found.`);
    }
    return found;
  }

  private toResource(guest: GuestRecord): GuestResource {
    return {
      ...guest,
      _links: buildGuestLinks(guest),
    };
  }
}
