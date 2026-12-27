import 'reflect-metadata';
import { getBullMqConnectionOptions, QueueRegistry } from '../queues';
import { createEmailWorker, EMAIL_WORKER_CONCURRENCY } from './email.worker';
import { createReportsWorker } from './reports.worker';

async function startWorkers(): Promise<void> {
  const connection = getBullMqConnectionOptions();
  const queueRegistry = new QueueRegistry(connection);

  const emailWorker = createEmailWorker({
    connection,
    queueRegistry,
    concurrency: EMAIL_WORKER_CONCURRENCY,
  });

  const reportsWorker = createReportsWorker({
    connection,
    queueRegistry,
    concurrency: 2,
  });

  console.log(
    `[Workers] BullMQ workers started (emailQueue concurrency=${EMAIL_WORKER_CONCURRENCY}, reportsQueue concurrency=2, pid=${process.pid}).`,
  );

  let shuttingDown = false;

  async function shutdown(signal: NodeJS.Signals): Promise<void> {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`[Workers] Received ${signal}. Closing BullMQ workers gracefully...`);

    await Promise.all([emailWorker.close(), reportsWorker.close()]);
    await queueRegistry.closeAll();

    console.log('[Workers] All BullMQ workers and queue connections closed cleanly.');
    process.exit(0);
  }

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });
  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });
}

startWorkers().catch((error: unknown) => {
  console.error('[Workers] Fatal error starting BullMQ workers:', error);
  process.exit(1);
});
