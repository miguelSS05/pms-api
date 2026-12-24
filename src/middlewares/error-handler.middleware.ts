import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../errors/app.error';
import { createProblemDetails, PROBLEM_TYPES } from '../errors/rfc7807';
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

export function errorHandlerMiddleware(
  error: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  const instance = req.originalUrl;

  if (error instanceof AppError) {
    const problem = createProblemDetails({
      type: error.type,
      title: error.title,
      status: error.status,
      detail: error.detail,
      instance,
      errors: error.errors,
    });
    res.status(error.status).type('application/problem+json').json(problem);
    return;
  }

  if (error instanceof ZodError) {
    const problem = createProblemDetails({
      type: PROBLEM_TYPES.VALIDATION_ERROR,
      title: 'Validation Error',
      status: 400,
      detail: 'Request validation failed. Review the errors array for details.',
      instance,
      errors: formatZodError(error),
    });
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
    res.status(400).type('application/problem+json').json(problem);
    return;
  }

  const problem = createProblemDetails({
    type: PROBLEM_TYPES.INTERNAL_SERVER_ERROR,
    title: 'Internal Server Error',
    status: 500,
    detail: 'An unexpected internal error occurred while processing the request.',
    instance,
  });

  res.status(500).type('application/problem+json').json(problem);
}
