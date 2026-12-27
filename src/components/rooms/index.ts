import { Router } from 'express';
import { RoomsController } from './rooms.controller';
import {
  CreateRoomSchema,
  PaginatedRoomsResource,
  PaginatedRoomsV2Resource,
  RoomPricingV2,
  RoomRecord,
  RoomResource,
  RoomStatus,
  RoomType,
  RoomV2Resource,
  UpdateRoomStatusSchema,
} from './rooms.dto';
import { RoomsRepository } from './rooms.repository';
import { createRoomsRouter, createRoomsV2Router } from './rooms.routes';
import { buildRoomLinks, RoomsService } from './rooms.service';

export { buildRoomLinks, CreateRoomSchema, RoomStatus, RoomType, UpdateRoomStatusSchema };
export type {
  PaginatedRoomsResource,
  PaginatedRoomsV2Resource,
  RoomPricingV2,
  RoomRecord,
  RoomResource,
  RoomV2Resource,
};

export interface RoomsModule {
  readonly router: Router;
  readonly v2Router: Router;
  reset(): void;
}

export function createRoomsModule(): RoomsModule {
  const repository = new RoomsRepository();
  const service = new RoomsService(repository);
  const controller = new RoomsController(service);
  const router = createRoomsRouter(controller);
  const v2Router = createRoomsV2Router(controller);

  return {
    router,
    v2Router,
    reset: (): void => repository.clear(),
  };
}
