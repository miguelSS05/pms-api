import { Router } from 'express';
import { BookingEmailDispatcher } from '../../queues';
import { BookingsController } from './bookings.controller';
import {
  BookingRecord,
  BookingResource,
  BookingStatus,
  CreateBookingDto,
  CreateBookingSchema,
  PaginatedBookingsResource,
  PaymentMethod,
  ProcessPaymentDto,
  ProcessPaymentSchema,
} from './bookings.dto';
import { BookingsRepository } from './bookings.repository';
import { createBookingsRouter } from './bookings.routes';
import {
  BookingsService,
  buildBookingLinks,
  RateCalculationOptions,
  RateCalculationResult,
} from './bookings.service';

export {
  BookingsController,
  BookingsRepository,
  BookingsService,
  BookingsService as BookingService,
  BookingStatus,
  buildBookingLinks,
  CreateBookingSchema,
  PaymentMethod,
  ProcessPaymentSchema,
};
export type {
  BookingRecord,
  BookingResource,
  CreateBookingDto,
  PaginatedBookingsResource,
  ProcessPaymentDto,
  RateCalculationOptions,
  RateCalculationResult,
};

export interface BookingsModuleOptions {
  emailDispatcher?: BookingEmailDispatcher;
}

export interface BookingsModule {
  readonly router: Router;
  readonly controller: BookingsController;
  readonly service: BookingsService;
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
    controller,
    service,
    reset: (): void => repository.clear(),
  };
}
