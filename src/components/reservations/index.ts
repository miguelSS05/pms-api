import { Router } from 'express';
import { ReservationsController } from './reservations.controller';
import {
  CreateReservationSchema,
  ReservationRecord,
  ReservationStatus,
} from './reservations.dto';
import { ReservationsRepository } from './reservations.repository';
import { createReservationsRouter } from './reservations.routes';
import { ReservationsService } from './reservations.service';

export { CreateReservationSchema, ReservationStatus };
export type { ReservationRecord };

export interface ReservationsModule {
  readonly router: Router;
  reset(): void;
}

export function createReservationsModule(): ReservationsModule {
  const repository = new ReservationsRepository();
  const service = new ReservationsService(repository);
  const controller = new ReservationsController(service);
  const router = createReservationsRouter(controller);

  return {
    router,
    reset: (): void => repository.clear(),
  };
}
