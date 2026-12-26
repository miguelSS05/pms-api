import { Request, Response } from 'express';
import { Options, rateLimit, RateLimitRequestHandler } from 'express-rate-limit';
import { loadConfig } from '../core/config';
import { createProblemDetails, PROBLEM_TYPES } from '../core/errors';

export interface RateLimiterOverrides {
  windowMs?: number;
  limit?: number;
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
    handler: buildRfc7807RateLimitHandler(
      windowMs,
      `Demasiados intentos de inicio de sesión desde esta IP (máximo ${limit} en ${Math.round(windowMs / 60_000)} minutos). Espere antes de reintentar.`,
    ),
  });
}
