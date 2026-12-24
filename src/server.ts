import cors from 'cors';
import express, { Express, NextFunction, Request, Response } from 'express';
import swaggerUi from 'swagger-ui-express';
import { ApiV1RouterBundle, createApiV1Router } from './api.router';
import { loadConfig } from './core/config';
import { DatabaseConnection } from './core/database';
import { openApiSpec } from './core/docs/swagger';
import { errorHandler, notFoundMiddleware, requestLogger } from './core/middlewares';

export interface CreateServerOptions {
  database?: DatabaseConnection;
  enableRequestLogger?: boolean;
}

export interface ServerBundle {
  readonly app: Express;
  readonly apiV1: ApiV1RouterBundle;
  readonly database: DatabaseConnection;
  markShuttingDown(): void;
}

export function createServer(options: CreateServerOptions = {}): ServerBundle {
  const app: Express = express();
  const database = options.database ?? new DatabaseConnection(loadConfig().database);
  const enableLogger = options.enableRequestLogger ?? true;
  let shuttingDown = false;

  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));

  if (enableLogger) {
    app.use(requestLogger);
  }

  // Inform HTTP clients to close keep-alive connections once shutdown begins
  app.use((_req: Request, res: Response, next: NextFunction) => {
    if (shuttingDown) {
      res.setHeader('Connection', 'close');
    }
    next();
  });

  app.get('/ping', (_req: Request, res: Response) => {
    res.status(200).type('text/plain').send('pong');
  });

  app.get('/health', (_req: Request, res: Response) => {
    res.status(shuttingDown ? 503 : 200).json({
      status: shuttingDown ? 'shutting_down' : 'ok',
      database: database.getStatus(),
    });
  });

  app.get('/api-docs.json', (_req: Request, res: Response) => {
    res.status(200).json(openApiSpec);
  });

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiSpec));

  const apiV1 = createApiV1Router();
  app.use('/api/v1', apiV1.router);

  app.use(notFoundMiddleware);
  app.use(errorHandler);

  return {
    app,
    apiV1,
    database,
    markShuttingDown: (): void => {
      shuttingDown = true;
    },
  };
}
