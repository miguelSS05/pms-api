import { Router } from 'express';
import { validateRequest } from '../../core/middlewares';
import { IdParamSchema } from '../../core/validation';
import { TasksController } from './tasks.controller';
import {
  CreateProjectTaskDtoSchema,
  CreateTaskDtoSchema,
  ListTasksQuerySchema,
  TaskFilterQuerySchema,
  UpdateTaskDtoSchema,
  UpdateTaskStatusDtoSchema,
} from './tasks.dto';

export function createTasksRouter(controller: TasksController): Router {
  const router = Router();

  router.post(
    '/',
    validateRequest({ body: CreateTaskDtoSchema }),
    controller.create,
  );

  router.get(
    '/',
    validateRequest({ query: ListTasksQuerySchema }),
    controller.list,
  );

  router.get(
    '/:id',
    validateRequest({ params: IdParamSchema }),
    controller.getById,
  );

  router.put(
    '/:id',
    validateRequest({ params: IdParamSchema, body: UpdateTaskDtoSchema }),
    controller.update,
  );

  router.patch(
    '/:id/status',
    validateRequest({ params: IdParamSchema, body: UpdateTaskStatusDtoSchema }),
    controller.updateStatus,
  );

  router.delete(
    '/:id',
    validateRequest({ params: IdParamSchema }),
    controller.remove,
  );

  return router;
}

export function createProjectTasksRouter(controller: TasksController): Router {
  const router = Router();

  router.post(
    '/:id/tasks',
    validateRequest({ params: IdParamSchema, body: CreateProjectTaskDtoSchema }),
    controller.createForProject,
  );

  router.get(
    '/:id/tasks',
    validateRequest({ params: IdParamSchema, query: TaskFilterQuerySchema }),
    controller.listByProject,
  );

  return router;
}
