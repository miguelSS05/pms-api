import { Router } from 'express';
import { ProjectController } from '../controllers/project.controller';
import { TaskController } from '../controllers/task.controller';
import { IdParamSchema, PaginationQuerySchema } from '../dtos/pagination.dto';
import { CreateProjectDtoSchema, UpdateProjectDtoSchema } from '../dtos/project.dto';
import { CreateTaskDtoSchema, TaskFilterQuerySchema } from '../dtos/task.dto';
import { validateRequest } from '../middlewares/validate.middleware';

export function createProjectRouter(
  projectController: ProjectController,
  taskController: TaskController,
): Router {
  const router = Router();

  router.post(
    '/',
    validateRequest({ body: CreateProjectDtoSchema }),
    projectController.create,
  );

  router.get(
    '/',
    validateRequest({ query: PaginationQuerySchema }),
    projectController.list,
  );

  router.get(
    '/:id',
    validateRequest({ params: IdParamSchema }),
    projectController.getById,
  );

  router.put(
    '/:id',
    validateRequest({ params: IdParamSchema, body: UpdateProjectDtoSchema }),
    projectController.update,
  );

  router.delete(
    '/:id',
    validateRequest({ params: IdParamSchema }),
    projectController.remove,
  );

  router.post(
    '/:id/tasks',
    validateRequest({ params: IdParamSchema, body: CreateTaskDtoSchema }),
    taskController.createForProject,
  );

  router.get(
    '/:id/tasks',
    validateRequest({ params: IdParamSchema, query: TaskFilterQuerySchema }),
    taskController.listByProject,
  );

  return router;
}
