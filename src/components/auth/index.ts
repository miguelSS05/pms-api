import { Router } from 'express';
import { RateLimitRequestHandler } from 'express-rate-limit';
import { AuthController } from './auth.controller';
import {
  LoginResponse,
  LoginSchema,
  PublicAuthAccount,
  RegisterUserSchema,
} from './auth.dto';
import { AuthRepository } from './auth.repository';
import { createAuthRouter } from './auth.routes';
import { AuthService } from './auth.service';

export { LoginSchema, RegisterUserSchema };
export type { LoginResponse, PublicAuthAccount };

export interface AuthModuleOptions {
  loginRateLimiter?: RateLimitRequestHandler;
}

export interface AuthModule {
  readonly router: Router;
  reset(): void;
}

export function createAuthModule(options: AuthModuleOptions = {}): AuthModule {
  const repository = new AuthRepository();
  const service = new AuthService(repository);
  const controller = new AuthController(service);
  const router = createAuthRouter(controller, options.loginRateLimiter);

  return {
    router,
    reset: (): void => repository.reset(),
  };
}
