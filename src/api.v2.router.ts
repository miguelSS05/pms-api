import { Router } from 'express';
import { RoomsModule } from './components/rooms';

export function createApiV2Router(roomsModule: RoomsModule): Router {
  const router = Router();

  router.use('/rooms', roomsModule.v2Router);
  console.log('[Router] RoomsModule (v2) -> /api/v2/rooms - Loaded');

  return router;
}
