import { Router } from 'express';
import { ProjectController } from '../controllers/project.controller';
import { TaskController } from '../controllers/task.controller';
import { createProjectRouter } from './project.routes';
import { createTaskRouter } from './task.routes';

export function createApiV1Router(
  projectController: ProjectController,
  taskController: TaskController,
): Router {
  const router = Router();

  router.use('/projects', createProjectRouter(projectController, taskController));
  router.use('/tasks', createTaskRouter(taskController));

  return router;
}
