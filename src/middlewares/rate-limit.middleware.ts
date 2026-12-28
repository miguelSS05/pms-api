import { Request, Response } from 'express';
import { Options, rateLimit, RateLimitRequestHandler, Store } from 'express-rate-limit';
import Redis from 'ioredis';
import { RedisReply, RedisStore } from 'rate-limit-redis';
import { loadConfig, RedisConfig } from '../core/config';
import { createProblemDetails, PROBLEM_TYPES } from '../core/errors';

export interface RateLimiterOverrides {
  windowMs?: number;
  limit?: number;
  store?: Store;
}

export interface RedisCommandClient {
  call(command: string, ...args: string[]): Promise<unknown>;
  quit(): Promise<unknown>;
}

/**
 * Crea un cliente Redis (ioredis) dedicado al almacén distribuido de rate limiting.
 * Incorpora manejo de errores no fatales para preservar la resiliencia del proceso.
 */
export function createRateLimitRedisClient(overrides: Partial<RedisConfig> = {}): Redis {
  const base = loadConfig().redis;
  const host = overrides.host ?? base.host;
  const port = overrides.port ?? base.port;
  const password = overrides.password !== undefined ? overrides.password : base.password;

  const client = new Redis({
    host,
    port,
    ...(password ? { password } : {}),
    maxRetriesPerRequest: 1,
    enableReadyCheck: false,
    lazyConnect: true,
  });

  client.on('error', (error: Error) => {
    console.warn(`[RateLimit:Redis] Connection warning: ${error.message}`);
  });

  return client;
}

/**
 * Construye un almacén distribuido RedisStore compatible con express-rate-limit
 * a partir de cualquier cliente Redis tipado (ioredis real o doble de prueba).
 */
export function createRedisRateLimitStore(
  prefix: string,
  client: RedisCommandClient,
): RedisStore {
  return new RedisStore({
    prefix,
    sendCommand: async (...args: string[]): Promise<RedisReply> => {
      const [command, ...rest] = args;
      if (!command) {
        throw new Error('Redis rate-limit store received an empty command.');
      }
      const reply = await client.call(command, ...rest);
      return reply as RedisReply;
    },
  });
}

function resolveRetryAfterSeconds(windowMs: number, res: Response): number {
  const resetHeader = res.getHeader('RateLimit-Reset');
  if (typeof resetHeader === 'number' && Number.isFinite(resetHeader) && resetHeader > 0) {
    return Math.ceil(resetHeader);
  }
  if (typeof resetHeader === 'string') {
    const parsed = Number.parseInt(resetHeader, 10);
    if (!Number.isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return Math.max(1, Math.ceil(windowMs / 1000));
}

function buildRfc7807RateLimitHandler(
  windowMs: number,
  detailMessage: string,
): Options['handler'] {
  return (req: Request, res: Response): void => {
    const retryAfterSeconds = resolveRetryAfterSeconds(windowMs, res);
    res.setHeader('Retry-After', String(retryAfterSeconds));

    const problem = createProblemDetails({
      type: PROBLEM_TYPES.TOO_MANY_REQUESTS,
      title: 'Too Many Requests',
      status: 429,
      detail: detailMessage,
      instance: req.originalUrl,
    });

    res.status(429).type('application/problem+json').json(problem);
  };
}

/**
 * Limitador global de la API (/api/*): máximo 100 peticiones cada 15 minutos por IP.
 * Emite cabeceras estándar RateLimit-* y, al exceder la cuota, responde HTTP 429
 * bajo IETF RFC 7807 con cabecera Retry-After.
 */
export function createGlobalRateLimiter(
  overrides: RateLimiterOverrides = {},
): RateLimitRequestHandler {
  const { rateLimit: cfg } = loadConfig();
  const windowMs = overrides.windowMs ?? cfg.windowMs;
  const limit = overrides.limit ?? cfg.globalMax;

  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(overrides.store ? { store: overrides.store } : {}),
    handler: buildRfc7807RateLimitHandler(
      windowMs,
      `Se ha excedido el límite global de ${limit} peticiones por ventana de ${Math.round(windowMs / 60_000)} minutos. Reintente más tarde.`,
    ),
  });
}

/**
 * Limitador estricto para autenticación (POST /api/v1/auth/login):
 * máximo 5 intentos por IP cada 15 minutos contra ataques de fuerza bruta.
 * Emite HTTP 429 bajo IETF RFC 7807 con cabecera Retry-After.
 */
export function createLoginRateLimiter(
  overrides: RateLimiterOverrides = {},
): RateLimitRequestHandler {
  const { rateLimit: cfg } = loadConfig();
  const windowMs = overrides.windowMs ?? cfg.windowMs;
  const limit = overrides.limit ?? cfg.loginMax;

  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(overrides.store ? { store: overrides.store } : {}),
    handler: buildRfc7807RateLimitHandler(
      windowMs,
      `Demasiados intentos de inicio de sesión desde esta IP (máximo ${limit} en ${Math.round(windowMs / 60_000)} minutos). Espere antes de reintentar.`,
    ),
  });
}

/**
 * Limitador OWASP API4 estricto para POST /api/users/login:
 * máximo 10 peticiones por minuto por IP (respaldado por RedisStore en producción).
 */
export function createUsersLoginRateLimiter(
  overrides: RateLimiterOverrides = {},
): RateLimitRequestHandler {
  const windowMs = overrides.windowMs ?? 60_000;
  const limit = overrides.limit ?? 10;

  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(overrides.store ? { store: overrides.store } : {}),
    handler: buildRfc7807RateLimitHandler(
      windowMs,
      `Se ha excedido el límite estricto de ${limit} intentos de login por minuto desde esta IP (OWASP API4). Espere antes de reintentar.`,
    ),
  });
}

/**
 * Limitador OWASP API4 general para /api/bookings:
 * controla el consumo sin restricciones de recursos en creación y consulta de reservas.
 */
export function createBookingsRateLimiter(
  overrides: RateLimiterOverrides = {},
): RateLimitRequestHandler {
  const windowMs = overrides.windowMs ?? 60_000;
  const limit = overrides.limit ?? 60;

  return rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    ...(overrides.store ? { store: overrides.store } : {}),
    handler: buildRfc7807RateLimitHandler(
      windowMs,
      `Se ha excedido el límite de ${limit} peticiones por minuto en /api/bookings (OWASP API4). Espere antes de reintentar.`,
    ),
  });
}
