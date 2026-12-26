import { Router } from 'express';
import { RateLimitRequestHandler } from 'express-rate-limit';
import { createLoginRateLimiter } from '../../middlewares/rate-limit.middleware';
import { validateSchema } from '../../middlewares/validate-schema.middleware';
import { AuthController } from './auth.controller';
import { LoginSchema, RegisterUserSchema } from './auth.dto';

export function createAuthRouter(
  controller: AuthController,
  loginRateLimiter: RateLimitRequestHandler = createLoginRateLimiter(),
): Router {
  const router = Router();

  router.post(
    '/register',
    validateSchema(RegisterUserSchema, 'body'),
    controller.register,
  );

  router.post(
    '/login',
    loginRateLimiter,
    validateSchema(LoginSchema, 'body'),
    controller.login,
  );

  return router;
}
