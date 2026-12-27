import { Router } from 'express';
import { IdParamSchema, PaginationQuerySchema } from '../../core/validation';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { deprecateEndpoint } from '../../middlewares/deprecation.middleware';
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

  // Endpoint v1 marcado como obsoleto (RFC 8594) anunciando la versión sucesora /api/v2/rooms
  router.get(
    '/',
    deprecateEndpoint({ successorUrl: '/api/v2/rooms' }),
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

  router.post(
    '/:id/checkout',
    authenticateJWT,
    authorizeRight('rooms:status_update'),
    validateSchema(IdParamSchema, 'params'),
    controller.checkout,
  );

  router.post(
    '/:id/maintenance/complete',
    authenticateJWT,
    authorizeRight('rooms:status_update'),
    validateSchema(IdParamSchema, 'params'),
    controller.completeMaintenance,
  );

  return router;
}

export function createRoomsV2Router(controller: RoomsController): Router {
  const router = Router();

  router.get(
    '/',
    authenticateJWT,
    authorizeRight('rooms:read'),
    validateSchema(PaginationQuerySchema, 'query'),
    controller.listV2,
  );

  return router;
}
