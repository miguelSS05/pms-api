import { NextFunction, Request, Response } from 'express';
import jwt, {
  JsonWebTokenError,
  JwtPayload,
  NotBeforeError,
  SignOptions,
  TokenExpiredError,
} from 'jsonwebtoken';
import { loadConfig } from '../core/config';
import { UnauthorizedError } from '../core/errors';

export interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  rights: string[];
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => isNonEmptyString(item));
}

function isAuthenticatedUserPayload(
  payload: string | JwtPayload,
): payload is JwtPayload & AuthenticatedUser {
  if (typeof payload !== 'object' || payload === null) {
    return false;
  }

  const record = payload as Record<string, unknown>;
  return (
    isNonEmptyString(record['id']) &&
    isNonEmptyString(record['email']) &&
    isNonEmptyString(record['role']) &&
    isStringArray(record['rights'])
  );
}

/**
 * Firma un token JWT con algoritmo HS256 estricto para un usuario autenticado.
 */
export function signAccessToken(
  user: AuthenticatedUser,
  options: Omit<SignOptions, 'algorithm'> = {},
): string {
  const { jwtSecret, jwtExpiresIn } = loadConfig();
  const payload: AuthenticatedUser = {
    id: user.id,
    email: user.email,
    role: user.role,
    rights: [...user.rights],
  };

  return jwt.sign(payload, jwtSecret, {
    expiresIn: jwtExpiresIn as SignOptions['expiresIn'],
    ...options,
    algorithm: 'HS256',
  });
}

/**
 * Verifica criptográficamente un token JWT con restricción estricta a HS256
 * y retorna los claims del usuario autenticado o lanza UnauthorizedError (HTTP 401).
 */
export function verifyAccessToken(token: string): AuthenticatedUser {
  const { jwtSecret } = loadConfig();

  try {
    const decoded = jwt.verify(token, jwtSecret, {
      algorithms: ['HS256'],
    });

    if (!isAuthenticatedUserPayload(decoded)) {
      throw new UnauthorizedError(
        'El payload del token JWT no contiene una estructura de usuario válida.',
      );
    }

    return {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role,
      rights: [...decoded.rights],
    };
  } catch (error: unknown) {
    if (error instanceof UnauthorizedError) {
      throw error;
    }

    if (error instanceof TokenExpiredError) {
      throw new UnauthorizedError('El token JWT ha expirado.');
    }

    if (error instanceof NotBeforeError) {
      throw new UnauthorizedError('El token JWT aún no es válido.');
    }

    if (error instanceof JsonWebTokenError) {
      throw new UnauthorizedError('Token JWT inválido o firma criptográfica corrupta.');
    }

    throw new UnauthorizedError('No fue posible verificar las credenciales de autenticación.');
  }
}

/**
 * Middleware de autenticación JWT (esquema Bearer, algoritmo HS256 estricto).
 * Extrae el token de Authorization, verifica su firma criptográfica contra JWT_SECRET
 * e inyecta req.user. Ante cualquier anomalía delega UnauthorizedError (RFC 7807 - HTTP 401).
 */
export function authenticateJWT(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(new UnauthorizedError('Token de autenticación ausente o esquema Bearer inválido.'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (token.length === 0 || /\s/.test(token)) {
    next(new UnauthorizedError('Token JWT malformado en la cabecera Authorization.'));
    return;
  }

  try {
    req.user = verifyAccessToken(token);
    next();
  } catch (error: unknown) {
    next(error);
  }
}
