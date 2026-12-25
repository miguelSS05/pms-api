import { Router } from 'express';
import { UsersController } from './users.controller';
import { PublicUser } from './users.dto';
import { User } from './users.entity';
import { UsersRepository } from './users.repository';
import { createUsersRouter } from './users.routes';
import { UsersService } from './users.service';

export { User };
export type { PublicUser };

export interface UsersModule {
  readonly router: Router;
  isActiveUser(id: string): boolean;
  reset(): void;
}

export function createUsersModule(): UsersModule {
  const repository = new UsersRepository();
  const service = new UsersService(repository);
  const controller = new UsersController(service);
  const router = createUsersRouter(controller);

  return {
    router,
    isActiveUser: (id: string): boolean => service.isActiveUser(id),
    reset: (): void => repository.clear(),
  };
}
