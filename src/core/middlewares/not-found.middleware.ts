import { NextFunction, Request, Response } from 'express';
import { NotFoundError } from '../errors';

export function notFoundMiddleware(req: Request, _res: Response, next: NextFunction): void {
  next(new NotFoundError(`Route '${req.method} ${req.originalUrl}' was not found.`));
}
