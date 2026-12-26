export interface ProblemDetailErrorItem {
  field: string;
  code: string;
  message: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  detail: string;
  instance: string;
  errors?: ProblemDetailErrorItem[];
}

export const PROBLEM_TYPES = {
  VALIDATION_ERROR: 'https://api.pms.local/errors/validation-error',
  UNPROCESSABLE_ENTITY: 'https://api.pms.local/errors/unprocessable-entity',
  UNAUTHORIZED: 'https://api.pms.local/errors/unauthorized',
  FORBIDDEN: 'https://api.pms.local/errors/forbidden',
  NOT_FOUND: 'https://api.pms.local/errors/not-found',
  BAD_REQUEST: 'https://api.pms.local/errors/bad-request',
  CONFLICT: 'https://api.pms.local/errors/conflict',
  TOO_MANY_REQUESTS: 'https://api.pms.local/errors/too-many-requests',
  INTERNAL_SERVER_ERROR: 'https://api.pms.local/errors/internal-server-error',
} as const;

export function createProblemDetails(params: ProblemDetails): ProblemDetails {
  const problem: ProblemDetails = {
    type: params.type,
    title: params.title,
    status: params.status,
    detail: params.detail,
    instance: params.instance,
  };

  if (params.errors && params.errors.length > 0) {
    problem.errors = params.errors;
  }

  return problem;
}
