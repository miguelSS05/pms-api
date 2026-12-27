import { Router } from 'express';
import { IdParamSchema, PaginationQuerySchema } from '../../core/validation';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { authorizeRight } from '../../middlewares/rbac.middleware';
import { validateSchema } from '../../middlewares/validate-schema.middleware';
import { GuestsController } from './guests.controller';
import { CreateGuestSchema, UpdateGuestSchema } from './guests.dto';

export function createGuestsRouter(controller: GuestsController): Router {
  const router = Router();

  router.post(
    '/',
    authenticateJWT,
    authorizeRight('guests:create'),
    validateSchema(CreateGuestSchema, 'body'),
    controller.create,
  );

  router.get(
    '/',
    authenticateJWT,
    authorizeRight('guests:read'),
    validateSchema(PaginationQuerySchema, 'query'),
    controller.list,
  );

  router.get(
    '/:id',
    authenticateJWT,
    authorizeRight('guests:read'),
    validateSchema(IdParamSchema, 'params'),
    controller.getById,
  );

  router.put(
    '/:id',
    authenticateJWT,
    authorizeRight('guests:update'),
    validateSchema(IdParamSchema, 'params'),
    validateSchema(UpdateGuestSchema, 'body'),
    controller.update,
  );

  router.delete(
    '/:id',
    authenticateJWT,
    authorizeRight('guests:delete'),
    validateSchema(IdParamSchema, 'params'),
    controller.remove,
  );

  return router;
}
