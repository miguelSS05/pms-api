import { Router } from 'express';
import { BookingEmailDispatcher } from '../../queues';
import { BookingsController } from './bookings.controller';
import {
  BookingRecord,
  BookingResource,
  BookingStatus,
  CreateBookingSchema,
  PaginatedBookingsResource,
  PaymentMethod,
  ProcessPaymentSchema,
} from './bookings.dto';
import { BookingsRepository } from './bookings.repository';
import { createBookingsRouter } from './bookings.routes';
import { BookingsService, buildBookingLinks } from './bookings.service';

export {
  BookingStatus,
  buildBookingLinks,
  CreateBookingSchema,
  PaymentMethod,
  ProcessPaymentSchema,
};
export type { BookingRecord, BookingResource, PaginatedBookingsResource };

export interface BookingsModuleOptions {
  emailDispatcher?: BookingEmailDispatcher;
}

export interface BookingsModule {
  readonly router: Router;
  reset(): void;
}

export function createBookingsModule(
  options: BookingsModuleOptions = {},
): BookingsModule {
  const repository = new BookingsRepository();
  const service = new BookingsService(repository, options.emailDispatcher);
  const controller = new BookingsController(service);
  const router = createBookingsRouter(controller);

  return {
    router,
    reset: (): void => repository.clear(),
  };
}
