import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../../utils/logger.util';
import { AppError, createProblemDetails, PROBLEM_TYPES } from '../errors';
import { formatZodError } from './validate.middleware';

interface JsonSyntaxError extends SyntaxError {
  status?: number;
  body?: unknown;
}

function isJsonSyntaxError(error: unknown): error is JsonSyntaxError {
  if (!(error instanceof SyntaxError)) {
    return false;
  }
  const candidate = error as JsonSyntaxError;
  return candidate.status === 400 && 'body' in candidate;
}

function buildRequestLogContext(req: Request, res: Response): Record<string, unknown> {
  const requestIdHeader = res.getHeader('X-Request-Id');
  return {
    method: req.method,
    path: req.originalUrl,
    ip: req.ip,
    requestId: typeof requestIdHeader === 'string' ? requestIdHeader : undefined,
  };
}

export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const instance = req.originalUrl;
  const reqContext = buildRequestLogContext(req, res);

  if (error instanceof AppError) {
    const problem = createProblemDetails({
      type: error.type,
      title: error.title,
      status: error.status,
      detail: error.detail,
      instance,
      errors: error.errors,
    });

    if (error.status >= 500) {
      logger.error(error.detail, { ...reqContext, status: error.status, type: error.type, stack: error.stack });
    } else {
      logger.warn(error.detail, { ...reqContext, status: error.status, type: error.type });
    }

    res.status(error.status).type('application/problem+json').json(problem);
    return;
  }

  if (error instanceof ZodError) {
    const errors = formatZodError(error);
    const problem = createProblemDetails({
      type: PROBLEM_TYPES.VALIDATION_ERROR,
      title: 'Validation Error',
      status: 400,
      detail: 'Request validation failed. Review the errors array for details.',
      instance,
      errors,
    });

    logger.warn('Zod DTO validation failed', { ...reqContext, status: 400, errorsCount: errors.length });
    res.status(400).type('application/problem+json').json(problem);
    return;
  }

  if (isJsonSyntaxError(error)) {
    const problem = createProblemDetails({
      type: PROBLEM_TYPES.BAD_REQUEST,
      title: 'Malformed JSON Payload',
      status: 400,
      detail: 'The request body contains invalid JSON syntax.',
      instance,
    });

    logger.warn('Malformed JSON payload received', { ...reqContext, status: 400 });
    res.status(400).type('application/problem+json').json(problem);
    return;
  }

  const stack = error instanceof Error ? error.stack : undefined;
  const message = error instanceof Error ? error.message : String(error);

  logger.error(`Unhandled internal error: ${message}`, {
    ...reqContext,
    status: 500,
    stack,
  });

  const problem = createProblemDetails({
    type: PROBLEM_TYPES.INTERNAL_SERVER_ERROR,
    title: 'Internal Server Error',
    status: 500,
    detail: 'An unexpected internal error occurred while processing the request.',
    instance,
  });

  res.status(500).type('application/problem+json').json(problem);
}
