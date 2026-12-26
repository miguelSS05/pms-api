import { Router } from 'express';
import { validateRequest } from '../../core/middlewares';
import { IdParamSchema, PaginationQuerySchema } from '../../core/validation';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { authorizeRight } from '../../middlewares/rbac.middleware';
import { RoomsController } from './rooms.controller';
import { CreateRoomDtoSchema, UpdateRoomStatusDtoSchema } from './rooms.dto';

export function createRoomsRouter(controller: RoomsController): Router {
  const router = Router();

  router.post(
    '/',
    authenticateJWT,
    authorizeRight('rooms:create'),
    validateRequest({ body: CreateRoomDtoSchema }),
    controller.create,
  );

  router.get(
    '/',
    authenticateJWT,
    authorizeRight('rooms:read'),
    validateRequest({ query: PaginationQuerySchema }),
    controller.list,
  );

  router.get(
    '/:id',
    authenticateJWT,
    authorizeRight('rooms:read'),
    validateRequest({ params: IdParamSchema }),
    controller.getById,
  );

  router.patch(
    '/:id/status',
    authenticateJWT,
    authorizeRight('rooms:status_update'),
    validateRequest({ params: IdParamSchema, body: UpdateRoomStatusDtoSchema }),
    controller.updateStatus,
  );

  return router;
}
