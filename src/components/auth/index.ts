import { Router } from 'express';
import { RateLimitRequestHandler } from 'express-rate-limit';
import { AuthController } from './auth.controller';
import {
  AuthAccountRecord,
  LoginDto,
  LoginResponse,
  LoginSchema,
  PublicAuthAccount,
  RegisterUserDto,
  RegisterUserSchema,
} from './auth.dto';
import { AuthRepository } from './auth.repository';
import { createAuthRouter } from './auth.routes';
import { AuthService } from './auth.service';

export { AuthController, AuthRepository, AuthService, LoginSchema, RegisterUserSchema };
export type {
  AuthAccountRecord,
  LoginDto,
  LoginResponse,
  PublicAuthAccount,
  RegisterUserDto,
};

export interface AuthModuleOptions {
  loginRateLimiter?: RateLimitRequestHandler;
}

export interface AuthModule {
  readonly router: Router;
  readonly controller: AuthController;
  readonly service: AuthService;
  reset(): void;
}

export function createAuthModule(options: AuthModuleOptions = {}): AuthModule {
  const repository = new AuthRepository();
  const service = new AuthService(repository);
  const controller = new AuthController(service);
  const router = createAuthRouter(controller, options.loginRateLimiter);

  return {
    router,
    controller,
    service,
    reset: (): void => repository.reset(),
  };
}
