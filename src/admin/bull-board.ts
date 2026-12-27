import { createBullBoard } from '@bull-board/api';
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter';
import { ExpressAdapter } from '@bull-board/express';
import { Router } from 'express';
import { QueueRegistry } from '../queues';

export const BULL_BOARD_BASE_PATH = '/api/admin/queues';

/**
 * Configura el panel de observabilidad Bull-Board registrando las tres colas del PMS:
 * emailQueue, reportsQueue y deadLetterQueue.
 */
export function createBullBoardRouter(queueRegistry: QueueRegistry): Router {
  const serverAdapter = new ExpressAdapter();
  serverAdapter.setBasePath(BULL_BOARD_BASE_PATH);

  createBullBoard({
    queues: [
      new BullMQAdapter(queueRegistry.emailQueue),
      new BullMQAdapter(queueRegistry.reportsQueue),
      new BullMQAdapter(queueRegistry.deadLetterQueue),
    ],
    serverAdapter,
  });

  return serverAdapter.getRouter() as Router;
}
