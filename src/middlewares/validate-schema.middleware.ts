import { NextFunction, Request, RequestHandler, Response } from 'express';
import { UnprocessableEntityError } from '../core/errors';
import {
  formatZodError,
  getValidatedData,
  StrictZodSchema,
} from '../core/middlewares';

export type ValidationTarget = 'body' | 'query' | 'params';

/**
 * Middleware factory de validación estricta con Zod (defensa OWASP API3:2023).
 * Valida req[target] contra un esquema con .strict(); ante campos no autorizados
 * (Mass Assignment) o reglas de negocio inválidas (.refine), delega HTTP 422
 * Unprocessable Entity bajo IETF RFC 7807 al manejador global de errores.
 */
export function validateSchema(
  schema: StrictZodSchema,
  target: ValidationTarget = 'body',
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const rawValue: unknown =
      target === 'body' ? req.body : target === 'query' ? req.query : req.params;

    const result = schema.safeParse(rawValue);

    if (!result.success) {
      const prefix = target === 'body' ? undefined : target;
      const errors = formatZodError(result.error, prefix);
      next(
        new UnprocessableEntityError(
          'Los datos enviados no cumplen con el esquema de validación requerido.',
          errors,
        ),
      );
      return;
    }

    const store = getValidatedData(res);
    store[target] = result.data;
    next();
  };
}
