import cors, { CorsOptions } from 'cors';
import express, { Express, NextFunction, Request, Response, Router } from 'express';
import { RateLimitRequestHandler } from 'express-rate-limit';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { BULL_BOARD_BASE_PATH, createBullBoardRouter } from './admin/bull-board';
import { ApiV1RouterBundle, createApiV1Router } from './api.router';
import { createApiV2Router } from './api.v2.router';
import { LoginSchema } from './components/auth';
import { CreateBookingSchema, ProcessPaymentSchema } from './components/bookings';
import { PatientsCachePort } from './components/patients';
import { loadConfig } from './core/config';
import { DatabaseConnection } from './core/database';
import { loadOpenApiDocument } from './core/docs/openapi.loader';
import { ForbiddenError } from './core/errors';
import {
  errorHandler,
  notFoundMiddleware,
  requestLogger,
  validateRequest,
} from './core/middlewares';
import { IdParamSchema, PaginationQuerySchema } from './core/validation';
import { adminPanelAuth } from './middlewares/admin-auth.middleware';
import { authenticateJWT } from './middlewares/auth.middleware';
import {
  createBookingsRateLimiter,
  createGlobalRateLimiter,
  createRateLimitRedisClient,
  createRedisRateLimitStore,
  createUsersLoginRateLimiter,
  RateLimiterOverrides,
  RedisCommandClient,
} from './middlewares/rate-limit.middleware';
import { authorizeRight } from './middlewares/rbac.middleware';
import { BookingEmailDispatcher, QueueRegistry } from './queues';

export interface CreateAppOptions {
  database?: DatabaseConnection;
  enableRequestLogger?: boolean;
  enableQueues?: boolean;
  enableRedisRateLimit?: boolean;
  rateLimitRedisClient?: RedisCommandClient;
  queueRegistry?: QueueRegistry;
  bookingEmailDispatcher?: BookingEmailDispatcher;
  globalRateLimit?: RateLimiterOverrides;
  loginRateLimit?: RateLimiterOverrides;
  usersLoginRateLimit?: RateLimiterOverrides;
  bookingsRateLimit?: RateLimiterOverrides;
}

export interface AppBundle {
  readonly app: Express;
  readonly apiV1: ApiV1RouterBundle;
  readonly database: DatabaseConnection;
  readonly queueRegistry: QueueRegistry | null;
  readonly rateLimitRedisClient: RedisCommandClient | null;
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

  // Almacén distribuido en Redis (rate-limit-redis) para Hardening OWASP API4
  const redisRateLimitEnabled = options.enableRedisRateLimit ?? queuesEnabled;
  const rateLimitRedisClient: RedisCommandClient | null =
    options.rateLimitRedisClient ??
    (redisRateLimitEnabled ? createRateLimitRedisClient() : null);

  // Healthcheck unificado del sistema, PostgreSQL y Redis (/health y /api/v1/health)
  const healthHandler = async (_req: Request, res: Response): Promise<void> => {
    const dbStatus = database.getStatus();
    let dbHealthy = dbStatus.connected;

    const activeDataSource = database.getDataSource();
    if (activeDataSource && activeDataSource.isInitialized) {
      try {
        await activeDataSource.query('SELECT 1');
        dbHealthy = true;
      } catch {
        dbHealthy = false;
      }
    }

    let redisStatus: {
      enabled: boolean;
      connected: boolean;
      status: 'PONG' | 'disabled' | 'disconnected';
    } = {
      enabled: Boolean(rateLimitRedisClient),
      connected: false,
      status: 'disabled',
    };

    if (rateLimitRedisClient) {
      try {
        const pong = await rateLimitRedisClient.call('PING');
        const isPong = String(pong).toUpperCase() === 'PONG';
        redisStatus = {
          enabled: true,
          connected: isPong,
          status: isPong ? 'PONG' : 'disconnected',
        };
      } catch {
        redisStatus = {
          enabled: true,
          connected: false,
          status: 'disconnected',
        };
      }
    }

    const overallHealthy =
      !shuttingDown && dbHealthy && (!redisStatus.enabled || redisStatus.connected);
    const statusLabel = shuttingDown ? 'shutting_down' : overallHealthy ? 'ok' : 'degraded';

    res.status(overallHealthy ? 200 : 503).json({
      status: statusLabel,
      service: 'pms-api',
      version: '4.1.0',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      database: {
        ...dbStatus,
        connected: dbHealthy,
      },
      redis: redisStatus,
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  const buildLimiterOverrides = (
    prefix: string,
    overrides: RateLimiterOverrides | undefined,
  ): RateLimiterOverrides => {
    if (overrides?.store || !rateLimitRedisClient) {
      return overrides ?? {};
    }
    return {
      ...overrides,
      store: createRedisRateLimitStore(prefix, rateLimitRedisClient),
    };
  };

  // 4. Rate Limiting Global en todas las rutas /api/* (100 req / 15 min)
  const globalRateLimiter: RateLimitRequestHandler = createGlobalRateLimiter(
    buildLimiterOverrides('pms:rl:global:', options.globalRateLimit),
  );
  app.use('/api', globalRateLimiter);

  // Adaptador de caché Redis AOF para persistencia y lectura cache-aside de pacientes
  const patientsCache: PatientsCachePort | undefined = rateLimitRedisClient
    ? {
        get: async (key: string): Promise<string | null> => {
          const result = await rateLimitRedisClient.call('GET', key);
          return typeof result === 'string' ? result : null;
        },
        set: async (key: string, value: string): Promise<unknown> =>
          rateLimitRedisClient.call('SET', key, value),
      }
    : undefined;

  // 5. Enrutadores centralizados versionados (/api/v1 y /api/v2)
  const apiV1 = createApiV1Router({
    database,
    patientsCache,
    loginRateLimit: buildLimiterOverrides('pms:rl:v1-login:', options.loginRateLimit),
    bookingEmailDispatcher: options.bookingEmailDispatcher ?? queueRegistry ?? undefined,
  });
  const apiV2Router = createApiV2Router(apiV1.roomsModule);

  app.use('/api/v1', apiV1.router);
  app.use('/api/v2', apiV2Router);
  app.use('/api/patients', apiV1.patientsModule.router);

  // 5b. Rutas endurecidas OWASP API4 con rate-limit-redis y validación estricta HTTP 400
  const usersLoginRateLimiter = createUsersLoginRateLimiter(
    buildLimiterOverrides('pms:rl:users-login:', options.usersLoginRateLimit),
  );
  const bookingsRateLimiter = createBookingsRateLimiter(
    buildLimiterOverrides('pms:rl:bookings:', options.bookingsRateLimit),
  );

  app.post(
    '/api/users/login',
    usersLoginRateLimiter,
    validateRequest({ body: LoginSchema }),
    apiV1.authModule.controller.login,
  );

  const bookingsApiRouter = Router();
  bookingsApiRouter.post(
    '/',
    authenticateJWT,
    authorizeRight('bookings:create'),
    validateRequest({ body: CreateBookingSchema }),
    apiV1.bookingsModule.controller.create,
  );
  bookingsApiRouter.get(
    '/',
    authenticateJWT,
    authorizeRight('bookings:read'),
    validateRequest({ query: PaginationQuerySchema }),
    apiV1.bookingsModule.controller.list,
  );
  bookingsApiRouter.get(
    '/:id',
    authenticateJWT,
    authorizeRight('bookings:read'),
    validateRequest({ params: IdParamSchema }),
    apiV1.bookingsModule.controller.getById,
  );
  bookingsApiRouter.delete(
    '/:id',
    authenticateJWT,
    authorizeRight('bookings:cancel'),
    validateRequest({ params: IdParamSchema }),
    apiV1.bookingsModule.controller.cancel,
  );
  bookingsApiRouter.post(
    '/:id/payment',
    authenticateJWT,
    authorizeRight('bookings:pay'),
    validateRequest({ params: IdParamSchema, body: ProcessPaymentSchema }),
    apiV1.bookingsModule.controller.processPayment,
  );

  app.use('/api/bookings', bookingsRateLimiter, bookingsApiRouter);

  // 6. Captura de rutas inexistentes y manejo centralizado RFC 7807
  app.use(notFoundMiddleware);
  app.use(errorHandler);

  return {
    app,
    apiV1,
    database,
    queueRegistry,
    rateLimitRedisClient,
    markShuttingDown: (): void => {
      shuttingDown = true;
    },
  };
}
