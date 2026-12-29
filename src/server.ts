import 'reflect-metadata';
import http, { Server } from 'node:http';
import { AppBundle, createApp, CreateAppOptions } from './app';
import { loadConfig } from './core/config';
import { DatabaseConnection } from './core/database';
import { WEBSOCKET_PATH, WebSocketGateway } from './gateways';
import { logger } from './utils/logger.util';

export type CreateServerOptions = CreateAppOptions;
export type ServerBundle = AppBundle;

export function createServer(options: CreateServerOptions = {}): ServerBundle {
  return createApp(options);
}

/**
 * Inicializa la conexión a base de datos, levanta el servidor HTTP escuchando
 * en 0.0.0.0 (compatible con contenedores Docker) y registra el protocolo
 * de Apagado Seguro (Graceful Shutdown) ante SIGINT y SIGTERM.
 */
export async function startServer(): Promise<Server> {
  const config = loadConfig();
  const database = new DatabaseConnection(config.database);

  await database.connect();

  const { app, queueRegistry, rateLimitRedisClient, markShuttingDown } = createServer({
    database,
  });

  const httpServer: Server = http.createServer(app);
  const wsGateway = WebSocketGateway.getInstance();
  wsGateway.attach(httpServer, WEBSOCKET_PATH);

  httpServer.listen(config.port, '0.0.0.0', () => {
    logger.info('PMS API server listening', {
      host: '0.0.0.0',
      port: config.port,
      env: config.nodeEnv,
      pid: process.pid,
      swaggerUrl: `http://localhost:${config.port}/api/docs`,
      wsUrl: `ws://localhost:${config.port}${WEBSOCKET_PATH}`,
      bullBoardEnabled: Boolean(queueRegistry),
    });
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

    console.log('[Shutdown] Stopping HTTP & WebSocket servers from accepting new connections...');
    void wsGateway.close().catch((wsError: unknown) => {
      console.error('[Shutdown] Error while closing WebSocketGateway:', wsError);
    });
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

  return httpServer;
}

if (require.main === module) {
  startServer().catch((error: unknown) => {
    console.error('[Bootstrap] Fatal startup error:', error);
    process.exit(1);
  });
}
