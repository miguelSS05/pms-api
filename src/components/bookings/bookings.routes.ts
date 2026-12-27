import { Router } from 'express';
import { IdParamSchema, PaginationQuerySchema } from '../../core/validation';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { authorizeRight } from '../../middlewares/rbac.middleware';
import { validateSchema } from '../../middlewares/validate-schema.middleware';
import { BookingsController } from './bookings.controller';
import { CreateBookingSchema, ProcessPaymentSchema } from './bookings.dto';

export function createBookingsRouter(controller: BookingsController): Router {
  const router = Router();

  router.post(
    '/',
    authenticateJWT,
    authorizeRight('bookings:create'),
    validateSchema(CreateBookingSchema, 'body'),
    controller.create,
  );

  router.get(
    '/',
    authenticateJWT,
    authorizeRight('bookings:read'),
    validateSchema(PaginationQuerySchema, 'query'),
    controller.list,
  );

  router.get(
    '/:id',
    authenticateJWT,
    authorizeRight('bookings:read'),
    validateSchema(IdParamSchema, 'params'),
    controller.getById,
  );

  router.delete(
    '/:id',
    authenticateJWT,
    authorizeRight('bookings:cancel'),
    validateSchema(IdParamSchema, 'params'),
    controller.cancel,
  );

  router.post(
    '/:id/payment',
    authenticateJWT,
    authorizeRight('bookings:pay'),
    validateSchema(IdParamSchema, 'params'),
    validateSchema(ProcessPaymentSchema, 'body'),
    controller.processPayment,
  );

  return router;
}
