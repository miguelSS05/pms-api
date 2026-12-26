import { Router } from 'express';
import { RoomsController } from './rooms.controller';
import {
  CreateRoomSchema,
  RoomRecord,
  RoomStatus,
  RoomType,
  UpdateRoomStatusSchema,
} from './rooms.dto';
import { RoomsRepository } from './rooms.repository';
import { createRoomsRouter } from './rooms.routes';
import { RoomsService } from './rooms.service';

export { CreateRoomSchema, RoomStatus, RoomType, UpdateRoomStatusSchema };
export type { RoomRecord };

export interface RoomsModule {
  readonly router: Router;
  reset(): void;
}

export function createRoomsModule(): RoomsModule {
  const repository = new RoomsRepository();
  const service = new RoomsService(repository);
  const controller = new RoomsController(service);
  const router = createRoomsRouter(controller);

  return {
    router,
    reset: (): void => repository.clear(),
  };
}
