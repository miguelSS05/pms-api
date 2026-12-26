import { Router } from 'express';
import { validateRequest } from '../../core/middlewares';
import { IdParamSchema, PaginationQuerySchema } from '../../core/validation';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { authorizeRight } from '../../middlewares/rbac.middleware';
import { UsersController } from './users.controller';
import { CreateUserDtoSchema, UpdateUserDtoSchema } from './users.dto';

export function createUsersRouter(controller: UsersController): Router {
  const router = Router();

  router.post(
    '/',
    validateRequest({ body: CreateUserDtoSchema }),
    controller.create,
  );

  router.get(
    '/',
    authenticateJWT,
    authorizeRight('users:read'),
    validateRequest({ query: PaginationQuerySchema }),
    controller.list,
  );

  router.get(
    '/:id',
    validateRequest({ params: IdParamSchema }),
    controller.getById,
  );

  router.put(
    '/:id',
    validateRequest({ params: IdParamSchema, body: UpdateUserDtoSchema }),
    controller.update,
  );

  router.delete(
    '/:id',
    validateRequest({ params: IdParamSchema }),
    controller.remove,
  );

  return router;
}
