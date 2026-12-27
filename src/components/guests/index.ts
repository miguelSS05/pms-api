import { Router } from 'express';
import { GuestsController } from './guests.controller';
import {
  CreateGuestSchema,
  GuestRecord,
  GuestResource,
  PaginatedGuestsResource,
  UpdateGuestSchema,
} from './guests.dto';
import { GuestsRepository } from './guests.repository';
import { createGuestsRouter } from './guests.routes';
import { buildGuestLinks, GuestsService } from './guests.service';

export { buildGuestLinks, CreateGuestSchema, UpdateGuestSchema };
export type { GuestRecord, GuestResource, PaginatedGuestsResource };

export interface GuestsModule {
  readonly router: Router;
  reset(): void;
}

export function createGuestsModule(): GuestsModule {
  const repository = new GuestsRepository();
  const service = new GuestsService(repository);
  const controller = new GuestsController(service);
  const router = createGuestsRouter(controller);

  return {
    router,
    reset: (): void => repository.clear(),
  };
}
