import cors from 'cors';
import express, { Express, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { ProjectController } from './controllers/project.controller';
import { TaskController } from './controllers/task.controller';
import { openApiSpec } from './docs/swagger';
import { errorHandlerMiddleware } from './middlewares/error-handler.middleware';
import { notFoundMiddleware } from './middlewares/not-found.middleware';
import { InMemoryStore } from './repositories/in-memory.store';
import { createApiV1Router } from './routes';
import { ProjectService } from './services/project.service';
import { TaskService } from './services/task.service';

export interface AppDependencies {
  store?: InMemoryStore;
}

export function createApp(deps: AppDependencies = {}): Express {
  const app: Express = express();

  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));

  app.get('/ping', (_req: Request, res: Response) => {
    res.status(200).type('text/plain').send('pong');
  });

  app.get('/api-docs.json', (_req: Request, res: Response) => {
    res.status(200).json(openApiSpec);
  });

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  const store = deps.store ?? new InMemoryStore();
  const projectService = new ProjectService(store);
  const taskService = new TaskService(store);
  const projectController = new ProjectController(projectService);
  const taskController = new TaskController(taskService);

  app.use('/api/v1', createApiV1Router(projectController, taskController));

  app.use(notFoundMiddleware);
  app.use(errorHandlerMiddleware);

  return app;
}
