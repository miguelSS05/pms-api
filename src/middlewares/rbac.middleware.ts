import { NextFunction, Request, RequestHandler, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../core/errors';

const FORBIDDEN_MESSAGE = 'No posee privilegios suficientes para ejecutar esta acción';

/**
 * Evalúa si la lista de permisos de un usuario satisface un derecho requerido.
 * Soporta coincidencia exacta (ej. 'rooms:status_update'), comodines de recurso
 * (ej. 'rooms:*'), comodines de acción (ej. '*:read') y comodín maestro ('*:*').
 */
export function hasPermission(userRights: readonly string[], requiredRight: string): boolean {
  const normalizedRequired = requiredRight.trim();
  if (normalizedRequired.length === 0) {
    return false;
  }

  const [reqResource, reqAction] = normalizedRequired.split(':');

  for (const rawRight of userRights) {
    const right = rawRight.trim();
    if (right.length === 0) {
      continue;
    }

    // Coincidencia exacta o comodín maestro para SUPER_ADMIN
    if (right === normalizedRequired || right === '*:*' || right === '*') {
      return true;
    }

    // Comodines de recurso ('rooms:*') o de acción ('*:read')
    if (reqResource && reqAction) {
      const [userResource, userAction] = right.split(':');
      if (userResource === reqResource && userAction === '*') {
        return true;
      }
      if (userResource === '*' && userAction === reqAction) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Middleware factory RBAC (Control de Acceso Basado en Derechos).
 * Verifica que req.user exista y posea el permiso requerido; en caso contrario
 * invoca next(new ForbiddenError(...)) emitiendo HTTP 403 bajo RFC 7807.
 */
export function authorizeRight(requiredRight: string): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new UnauthorizedError('Contexto de usuario autenticado requerido.'));
      return;
    }

    if (!hasPermission(req.user.rights, requiredRight)) {
      next(new ForbiddenError(FORBIDDEN_MESSAGE));
      return;
    }

    next();
  };
}
