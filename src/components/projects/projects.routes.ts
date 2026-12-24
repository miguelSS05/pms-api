import { Router } from 'express';
import { validateRequest } from '../../core/middlewares';
import { IdParamSchema, PaginationQuerySchema } from '../../core/validation';
import { ProjectsController } from './projects.controller';
import { CreateProjectDtoSchema, UpdateProjectDtoSchema } from './projects.dto';

export function createProjectsRouter(controller: ProjectsController): Router {
  const router = Router();

  router.post(
    '/',
    validateRequest({ body: CreateProjectDtoSchema }),
    controller.create,
  );

  router.get(
    '/',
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
    validateRequest({ params: IdParamSchema, body: UpdateProjectDtoSchema }),
    controller.update,
  );

  router.delete(
    '/:id',
    validateRequest({ params: IdParamSchema }),
    controller.remove,
  );

  return router;
}
