import 'reflect-metadata';
import { Server } from 'node:http';
import { loadConfig } from './core/config';
import { DatabaseConnection } from './core/database';
import { createServer } from './server';

async function bootstrap(): Promise<void> {
  const config = loadConfig();
  const database = new DatabaseConnection(config.database);

  await database.connect();

  const { app, queueRegistry, rateLimitRedisClient, markShuttingDown } = createServer({
    database,
  });

  const httpServer: Server = app.listen(config.port, () => {
    console.log(
      `[Server] PMS API listening on http://localhost:${config.port} (env=${config.nodeEnv}, pid=${process.pid})`,
    );
    console.log(`[Server] Swagger UI available at http://localhost:${config.port}/api/docs`);
    if (queueRegistry) {
      console.log(
        `[Server] Bull-Board Admin UI available at http://localhost:${config.port}/api/admin/queues`,
      );
    }
  });

  let isShuttingDown = false;

  function initiateGracefulShutdown(signal: NodeJS.Signals): void {
    if (isShuttingDown) {
      console.warn(`[Shutdown] Signal ${signal} received while shutdown is already in progress.`);
      return;
    }

    isShuttingDown = true;
    markShuttingDown();

    console.log(
      `[Shutdown] Received ${signal}. Initiating graceful shutdown protocol (timeout=${config.shutdownTimeoutMs}ms)...`,
    );

    const forceExitTimer: NodeJS.Timeout = setTimeout(() => {
      console.error(
        `[Shutdown] Safety timeout of ${config.shutdownTimeoutMs}ms exceeded. Active connections remained open; forcing process exit (code 1).`,
      );
      process.exit(1);
    }, config.shutdownTimeoutMs);

    forceExitTimer.unref();

    console.log('[Shutdown] Stopping HTTP server from accepting new connections...');
    httpServer.close((closeError?: Error) => {
      void (async () => {
        if (closeError) {
          console.error('[Shutdown] Error while closing HTTP server:', closeError);
          clearTimeout(forceExitTimer);
          process.exit(1);
          return;
        }

        console.log('[Shutdown] All active HTTP requests completed and HTTP server closed.');

        try {
          if (queueRegistry) {
            await queueRegistry.closeAll();
            console.log('[Shutdown] BullMQ queues closed cleanly.');
          }
          if (rateLimitRedisClient) {
            await rateLimitRedisClient.quit();
            console.log('[Shutdown] Rate-limit Redis client closed cleanly.');
          }
          await database.close();
        } catch (dbError: unknown) {
          console.error('[Shutdown] Error while closing database connection pool:', dbError);
          clearTimeout(forceExitTimer);
          process.exit(1);
          return;
        }

        clearTimeout(forceExitTimer);
        console.log('[Shutdown] Graceful shutdown completed successfully. Exiting with code 0.');
        process.exit(0);
      })();
    });

    // Close idle keep-alive sockets immediately while allowing in-flight requests to finish
    httpServer.closeIdleConnections();
  }

  process.on('SIGINT', () => initiateGracefulShutdown('SIGINT'));
  process.on('SIGTERM', () => initiateGracefulShutdown('SIGTERM'));
}

bootstrap().catch((error: unknown) => {
  console.error('[Bootstrap] Fatal startup error:', error);
  process.exit(1);
});
