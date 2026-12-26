import { Router } from 'express';
import { IdParamSchema, PaginationQuerySchema } from '../../core/validation';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { authorizeRight } from '../../middlewares/rbac.middleware';
import { validateSchema } from '../../middlewares/validate-schema.middleware';
import { RoomsController } from './rooms.controller';
import { CreateRoomSchema, UpdateRoomStatusSchema } from './rooms.dto';

export function createRoomsRouter(controller: RoomsController): Router {
  const router = Router();

  router.post(
    '/',
    authenticateJWT,
    authorizeRight('rooms:create'),
    validateSchema(CreateRoomSchema, 'body'),
    controller.create,
  );

  router.get(
    '/',
    authenticateJWT,
    authorizeRight('rooms:read'),
    validateSchema(PaginationQuerySchema, 'query'),
    controller.list,
  );

  router.get(
    '/:id',
    authenticateJWT,
    authorizeRight('rooms:read'),
    validateSchema(IdParamSchema, 'params'),
    controller.getById,
  );

  router.patch(
    '/:id/status',
    authenticateJWT,
    authorizeRight('rooms:status_update'),
    validateSchema(IdParamSchema, 'params'),
    validateSchema(UpdateRoomStatusSchema, 'body'),
    controller.updateStatus,
  );

  return router;
}
