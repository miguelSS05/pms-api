import { PROBLEM_TYPES, ProblemDetailErrorItem } from './rfc7807';

export class AppError extends Error {
  public readonly status: number;
  public readonly type: string;
  public readonly title: string;
  public readonly detail: string;
  public readonly errors?: ProblemDetailErrorItem[];

  constructor(params: {
    status: number;
    type: string;
    title: string;
    detail: string;
    errors?: ProblemDetailErrorItem[];
  }) {
    super(params.detail);
    this.name = this.constructor.name;
    this.status = params.status;
    this.type = params.type;
    this.title = params.title;
    this.detail = params.detail;
    this.errors = params.errors;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class UnauthorizedError extends AppError {
  constructor(detail: string) {
    super({
      status: 401,
      type: PROBLEM_TYPES.UNAUTHORIZED,
      title: 'Unauthorized',
      detail,
    });
  }
}

export class ForbiddenError extends AppError {
  constructor(detail: string) {
    super({
      status: 403,
      type: PROBLEM_TYPES.FORBIDDEN,
      title: 'Forbidden',
      detail,
    });
  }
}

export class NotFoundError extends AppError {
  constructor(detail: string) {
    super({
      status: 404,
      type: PROBLEM_TYPES.NOT_FOUND,
      title: 'Resource Not Found',
      detail,
    });
  }
}

export class BadRequestError extends AppError {
  constructor(detail: string) {
    super({
      status: 400,
      type: PROBLEM_TYPES.BAD_REQUEST,
      title: 'Bad Request',
      detail,
    });
  }
}

export class ConflictError extends AppError {
  constructor(detail: string) {
    super({
      status: 409,
      type: PROBLEM_TYPES.CONFLICT,
      title: 'Resource Conflict',
      detail,
    });
  }
}

export class ValidationError extends AppError {
  constructor(detail: string, errors: ProblemDetailErrorItem[]) {
    super({
      status: 400,
      type: PROBLEM_TYPES.VALIDATION_ERROR,
      title: 'Validation Error',
      detail,
      errors,
    });
  }
}

export class UnprocessableEntityError extends AppError {
  constructor(detail: string, errors: ProblemDetailErrorItem[]) {
    super({
      status: 422,
      type: PROBLEM_TYPES.UNPROCESSABLE_ENTITY,
      title: 'Unprocessable Entity',
      detail,
      errors,
    });
  }
}

export class TooManyRequestsError extends AppError {
  constructor(detail: string) {
    super({
      status: 429,
      type: PROBLEM_TYPES.TOO_MANY_REQUESTS,
      title: 'Too Many Requests',
      detail,
    });
  }
}
