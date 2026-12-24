import { Router } from 'express';
import { TaskController } from '../controllers/task.controller';
import { IdParamSchema } from '../dtos/pagination.dto';
import { UpdateTaskStatusDtoSchema } from '../dtos/task.dto';
import { validateRequest } from '../middlewares/validate.middleware';

export function createTaskRouter(taskController: TaskController): Router {
  const router = Router();

  router.patch(
    '/:id/status',
    validateRequest({ params: IdParamSchema, body: UpdateTaskStatusDtoSchema }),
    taskController.updateStatus,
  );

  return router;
}
