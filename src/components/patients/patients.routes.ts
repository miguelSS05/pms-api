import { Router } from 'express';
import { IdParamSchema, PaginationQuerySchema } from '../../core/validation';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { authorizeRight } from '../../middlewares/rbac.middleware';
import { validateSchema } from '../../middlewares/validate-schema.middleware';
import { PatientsController } from './patients.controller';
import { CreatePatientSchema } from './patients.dto';

export function createPatientsRouter(controller: PatientsController): Router {
  const router = Router();

  router.post(
    '/',
    authenticateJWT,
    authorizeRight('patients:create'),
    validateSchema(CreatePatientSchema, 'body'),
    controller.create,
  );

  router.get(
    '/',
    authenticateJWT,
    authorizeRight('patients:read'),
    validateSchema(PaginationQuerySchema, 'query'),
    controller.list,
  );

  router.get(
    '/:id',
    authenticateJWT,
    authorizeRight('patients:read'),
    validateSchema(IdParamSchema, 'params'),
    controller.getById,
  );

  return router;
}
