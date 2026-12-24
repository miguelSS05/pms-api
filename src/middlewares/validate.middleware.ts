import { NextFunction, Request, Response } from 'express';
import { ZodError, ZodIssue, ZodType, ZodTypeDef } from 'zod';
import { ValidationError } from '../errors/app.error';
import { ProblemDetailErrorItem } from '../errors/rfc7807';

export type StrictZodSchema = ZodType<unknown, ZodTypeDef, unknown>;

export interface RequestValidationSchemas {
  body?: StrictZodSchema;
  query?: StrictZodSchema;
  params?: StrictZodSchema;
}

export interface ValidatedDataStore {
  body?: unknown;
  query?: unknown;
  params?: unknown;
}

export function formatZodError(error: ZodError, sourcePrefix?: string): ProblemDetailErrorItem[] {
  const items: ProblemDetailErrorItem[] = [];

  for (const issue of error.issues) {
    items.push(...mapZodIssue(issue, sourcePrefix));
  }

  return items;
}

function mapZodIssue(issue: ZodIssue, sourcePrefix?: string): ProblemDetailErrorItem[] {
  const basePath = issue.path.map(String).join('.');

  if (issue.code === 'unrecognized_keys') {
    return issue.keys.map((key) => {
      const fullPath = basePath ? `${basePath}.${key}` : key;
      const field = sourcePrefix ? `${sourcePrefix}.${fullPath}` : fullPath;
      return {
        field,
        code: 'unrecognized_key',
        message: `Field '${key}' is not allowed (strict schema / Mass Assignment protection)`,
      };
    });
  }

  const field = basePath
    ? sourcePrefix
      ? `${sourcePrefix}.${basePath}`
      : basePath
    : sourcePrefix ?? 'request';

  return [
    {
      field,
      code: issue.code,
      message: issue.message,
    },
  ];
}

export function getValidatedData(res: Response): ValidatedDataStore {
  const existing: unknown = res.locals['validated'];
  if (typeof existing === 'object' && existing !== null) {
    return existing as ValidatedDataStore;
  }
  const store: ValidatedDataStore = {};
  res.locals['validated'] = store;
  return store;
}

export function validateRequest(schemas: RequestValidationSchemas) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const errors: ProblemDetailErrorItem[] = [];
    const store = getValidatedData(res);

    if (schemas.params) {
      const rawParams: unknown = req.params;
      const result = schemas.params.safeParse(rawParams);
      if (!result.success) {
        errors.push(...formatZodError(result.error, 'params'));
      } else {
        store.params = result.data;
      }
    }

    if (schemas.query) {
      const rawQuery: unknown = req.query;
      const result = schemas.query.safeParse(rawQuery);
      if (!result.success) {
        errors.push(...formatZodError(result.error, 'query'));
      } else {
        store.query = result.data;
      }
    }

    if (schemas.body) {
      const rawBody: unknown = req.body;
      const result = schemas.body.safeParse(rawBody);
      if (!result.success) {
        errors.push(...formatZodError(result.error));
      } else {
        store.body = result.data;
      }
    }

    if (errors.length > 0) {
      next(
        new ValidationError(
          'Request validation failed. Review the errors array for invalid or unauthorized fields.',
          errors,
        ),
      );
      return;
    }

    next();
  };
}
