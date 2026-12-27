import cors, { CorsOptions } from 'cors';
import express, { Express, NextFunction, Request, Response } from 'express';
import { RateLimitRequestHandler } from 'express-rate-limit';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { BULL_BOARD_BASE_PATH, createBullBoardRouter } from './admin/bull-board';
import { ApiV1RouterBundle, createApiV1Router } from './api.router';
import { createApiV2Router } from './api.v2.router';
import { loadConfig } from './core/config';
import { DatabaseConnection } from './core/database';
import { loadOpenApiDocument } from './core/docs/openapi.loader';
import { ForbiddenError } from './core/errors';
import { errorHandler, notFoundMiddleware, requestLogger } from './core/middlewares';
import { adminPanelAuth } from './middlewares/admin-auth.middleware';
import {
  createGlobalRateLimiter,
  RateLimiterOverrides,
} from './middlewares/rate-limit.middleware';
import { BookingEmailDispatcher, QueueRegistry } from './queues';

export interface CreateAppOptions {
  database?: DatabaseConnection;
  enableRequestLogger?: boolean;
  enableQueues?: boolean;
  queueRegistry?: QueueRegistry;
  bookingEmailDispatcher?: BookingEmailDispatcher;
  globalRateLimit?: RateLimiterOverrides;
  loginRateLimit?: RateLimiterOverrides;
}

export interface AppBundle {
  readonly app: Express;
  readonly apiV1: ApiV1RouterBundle;
  readonly database: DatabaseConnection;
  readonly queueRegistry: QueueRegistry | null;
  markShuttingDown(): void;
}

/**
 * Construye las opciones CORS con lista blanca dinámica tomada de
 * process.env.CLIENT_ORIGIN_WHITELIST, credenciales habilitadas y
 * exposición de cabeceras estándar RateLimit-*.
 */
function buildCorsOptions(): CorsOptions {
  return {
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ): void => {
      // Permite herramientas CLI (curl, Postman) y llamadas same-origin sin cabecera Origin
      if (!origin) {
        callback(null, true);
        return;
      }

      const whitelist = loadConfig().clientOriginWhitelist;
      if (whitelist.includes(origin)) {
        callback(null, true);
        return;
      }

      callback(
        new ForbiddenError(
          `Origen CORS '${origin}' bloqueado por la política de lista blanca del servidor.`,
        ),
      );
    },
    credentials: true,
    exposedHeaders: [
      'RateLimit-Limit',
      'RateLimit-Remaining',
      'RateLimit-Reset',
      'RateLimit-Policy',
      'Retry-After',
      'Deprecation',
      'Sunset',
      'Link',
    ],
  };
}

/**
 * Inicializa la aplicación Express con el pipeline defensivo multicapa:
 * Helmet (HSTS 1 año + subdominios, frameguard DENY, sin X-Powered-By, CSP)
 * -> CORS dinámico -> RateLimit Global (/api/*) -> Rutas /api/v1 -> ErrorHandler RFC 7807.
 */
export function createApp(options: CreateAppOptions = {}): AppBundle {
  const app: Express = express();
  const config = loadConfig();
  const database = options.database ?? new DatabaseConnection(config.database);
  const enableLogger = options.enableRequestLogger ?? true;
  let shuttingDown = false;

  // 1. Hardening HTTP con Helmet (deshabilita X-Powered-By, activa HSTS, frameguard y CSP)
  app.disable('x-powered-by');
  app.use(
    helmet({
      hsts: {
        maxAge: 31536000,
        includeSubDomains: true,
        preload: true,
      },
      frameguard: {
        action: 'deny',
      },
      xPoweredBy: false,
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:'],
        },
      },
    }),
  );

  // 2. Política CORS con lista blanca dinámica (CLIENT_ORIGIN_WHITELIST) y RateLimit-* expuestas
  app.use(cors(buildCorsOptions()));

  // 3. Parsers de cuerpo JSON / URL-encoded y observabilidad HTTP
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));

  if (enableLogger) {
    app.use(requestLogger);
  }

  // Cierre ordenado de conexiones keep-alive durante Graceful Shutdown
  app.use((_req: Request, res: Response, next: NextFunction) => {
    if (shuttingDown) {
      res.setHeader('Connection', 'close');
    }
    next();
  });

  // Endpoints de infraestructura y documentación viva
  app.get('/ping', (_req: Request, res: Response) => {
    res.status(200).type('text/plain').send('pong');
  });

  app.get('/health', (_req: Request, res: Response) => {
    res.status(shuttingDown ? 503 : 200).json({
      status: shuttingDown ? 'shutting_down' : 'ok',
      database: database.getStatus(),
    });
  });

  const openApiDocument = loadOpenApiDocument();

  app.get('/api/docs.json', (_req: Request, res: Response) => {
    res.status(200).json(openApiDocument);
  });

  app.get('/api-docs.json', (_req: Request, res: Response) => {
    res.status(200).json(openApiDocument);
  });

  // Documentación interactiva Swagger UI canónica en /api/docs (y alias legado /api-docs)
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiDocument));

  // Panel administrativo de observabilidad Bull-Board en /api/admin/queues (JWT ADMIN o HTTP Basic)
  const queuesEnabled = options.enableQueues ?? config.redis.enabled;
  const queueRegistry: QueueRegistry | null =
    options.queueRegistry ?? (queuesEnabled ? new QueueRegistry() : null);

  if (queueRegistry) {
    app.use(BULL_BOARD_BASE_PATH, adminPanelAuth, createBullBoardRouter(queueRegistry));
    console.log(`[Admin] Bull-Board observability panel mounted at ${BULL_BOARD_BASE_PATH}`);
  }

  // 4. Rate Limiting Global en todas las rutas /api/* (100 req / 15 min)
  const globalRateLimiter: RateLimitRequestHandler = createGlobalRateLimiter(
    options.globalRateLimit,
  );
  app.use('/api', globalRateLimiter);

  // 5. Enrutadores centralizados versionados (/api/v1 y /api/v2)
  const apiV1 = createApiV1Router({
    loginRateLimit: options.loginRateLimit,
    bookingEmailDispatcher: options.bookingEmailDispatcher ?? queueRegistry ?? undefined,
  });
  const apiV2Router = createApiV2Router(apiV1.roomsModule);

  app.use('/api/v1', apiV1.router);
  app.use('/api/v2', apiV2Router);

  // 6. Captura de rutas inexistentes y manejo centralizado RFC 7807
  app.use(notFoundMiddleware);
  app.use(errorHandler);

  return {
    app,
    apiV1,
    database,
    queueRegistry,
    markShuttingDown: (): void => {
      shuttingDown = true;
    },
  };
}
