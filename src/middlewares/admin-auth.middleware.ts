import { timingSafeEqual } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';
import jwt, { JwtPayload } from 'jsonwebtoken';
import { loadConfig } from '../core/config';
import { ForbiddenError, UnauthorizedError } from '../core/errors';
import { hasPermission } from './rbac.middleware';

const ALLOWED_ADMIN_ROLES = new Set(['ADMIN', 'SUPER_ADMIN']);

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}

/**
 * Middleware de seguridad para rutas administrativas (/api/admin/queues — Bull-Board).
 * Acepta:
 * 1) Bearer JWT HS256 con rol ADMIN / SUPER_ADMIN o derecho 'queues:admin' / '*:*'.
 * 2) Autenticación HTTP Basic defensiva (ADMIN_BASIC_USER / ADMIN_BASIC_PASSWORD)
 *    para acceso interactivo desde navegador web.
 */
export function adminPanelAuth(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  const config = loadConfig();

  if (!authHeader) {
    res.setHeader('WWW-Authenticate', 'Basic realm="PMS Admin Queues (Bull-Board)"');
    next(
      new UnauthorizedError(
        'Autenticación administrativa requerida (Bearer JWT con rol ADMIN o HTTP Basic).',
      ),
    );
    return;
  }

  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    try {
      const decoded = jwt.verify(token, config.jwtSecret, {
        algorithms: ['HS256'],
      }) as JwtPayload;

      const role = typeof decoded['role'] === 'string' ? decoded['role'] : '';
      const rights = Array.isArray(decoded['rights'])
        ? decoded['rights'].filter((item): item is string => typeof item === 'string')
        : [];

      if (
        ALLOWED_ADMIN_ROLES.has(role.toUpperCase()) ||
        hasPermission(rights, 'queues:admin')
      ) {
        next();
        return;
      }

      next(
        new ForbiddenError(
          'No posee privilegios administrativos (ADMIN) para acceder al panel de colas.',
        ),
      );
      return;
    } catch {
      next(new UnauthorizedError('Token JWT administrativo inválido o expirado.'));
      return;
    }
  }

  if (authHeader.startsWith('Basic ')) {
    const encoded = authHeader.slice('Basic '.length).trim();
    const decoded = Buffer.from(encoded, 'base64').toString('utf-8');
    const separatorIdx = decoded.indexOf(':');
    if (separatorIdx !== -1) {
      const username = decoded.slice(0, separatorIdx);
      const password = decoded.slice(separatorIdx + 1);

      if (
        constantTimeEquals(username, config.adminAuth.username) &&
        constantTimeEquals(password, config.adminAuth.password)
      ) {
        next();
        return;
      }
    }
  }

  res.setHeader('WWW-Authenticate', 'Basic realm="PMS Admin Queues (Bull-Board)"');
  next(new UnauthorizedError('Credenciales administrativas inválidas.'));
}
