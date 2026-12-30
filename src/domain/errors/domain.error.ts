export class DomainError extends Error {
  public readonly code: string;
  public readonly httpStatus: number;

  constructor(code: string, message: string, httpStatus: number) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.httpStatus = httpStatus;
  }
}

export class DomainValidationError extends DomainError {
  constructor(message: string) {
    super('DOMAIN_VALIDATION_ERROR', message, 400);
  }
}

export class DomainConflictError extends DomainError {
  constructor(message: string) {
    super('DOMAIN_CONFLICT_ERROR', message, 409);
  }
}

export class DomainNotFoundError extends DomainError {
  constructor(message: string) {
    super('DOMAIN_NOT_FOUND_ERROR', message, 404);
  }
}
