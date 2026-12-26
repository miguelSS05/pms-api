import { Router } from 'express';
import { PaginationQuerySchema } from '../../core/validation';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { authorizeRight } from '../../middlewares/rbac.middleware';
import { validateSchema } from '../../middlewares/validate-schema.middleware';
import { ReservationsController } from './reservations.controller';
import { CreateReservationSchema } from './reservations.dto';

export function createReservationsRouter(controller: ReservationsController): Router {
  const router = Router();

  router.post(
    '/',
    authenticateJWT,
    authorizeRight('reservations:create'),
    validateSchema(CreateReservationSchema, 'body'),
    controller.create,
  );

  router.get(
    '/',
    authenticateJWT,
    authorizeRight('reservations:read'),
    validateSchema(PaginationQuerySchema, 'query'),
    controller.list,
  );

  return router;
}
