import { randomUUID } from 'node:crypto';
import { IncomingMessage, Server as HttpServer } from 'node:http';
import { Duplex } from 'node:stream';
import { RawData, WebSocket, WebSocketServer } from 'ws';
import { logger } from '../utils/logger.util';

export const WEBSOCKET_NOTIFICATIONS_PATH = '/ws/notifications';
export const WEBSOCKET_PATH = WEBSOCKET_NOTIFICATIONS_PATH;
export const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;

export interface WebSocketBroadcastEnvelope<T = unknown> {
  event: string;
  data: T;
  timestamp: string;
}

export interface AttachWebSocketOptions {
  paths?: string[];
  heartbeatIntervalMs?: number;
}

interface InboundClientMessage {
  event?: string;
  data?: unknown;
}

/**
 * Gateway modular WebSocket (RFC 6455) basado en el patrón Singleton.
 * Se adjunta al servidor HTTP nativo en `/ws/notifications` (y alias `/ws`),
 * implementa Heartbeat automático (ping/pong cada 30 s) para depurar sockets zombis
 * y difunde eventos clínicos en tiempo real mediante Broadcasting tipado.
 */
export class WebSocketGateway {
  private static instance: WebSocketGateway | null = null;
  private wss: WebSocketServer | null = null;
  private attachedServer: HttpServer | null = null;
  private upgradeHandler: ((req: IncomingMessage, socket: Duplex, head: Buffer) => void) | null =
    null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private readonly aliveClients = new WeakMap<WebSocket, boolean>();

  private constructor() {}

  public static getInstance(): WebSocketGateway {
    if (!WebSocketGateway.instance) {
      WebSocketGateway.instance = new WebSocketGateway();
    }
    return WebSocketGateway.instance;
  }

  /**
   * Adjunta WebSocketServer en modo noServer al servidor HTTP nativo aceptando
   * conexiones en `/ws/notifications` (y alias legado `/ws`) con Heartbeat cada 30s.
   */
  public attach(
    httpServer: HttpServer,
    pathOrOptions: string | AttachWebSocketOptions = {},
  ): WebSocketServer {
    if (this.wss) {
      return this.wss;
    }

    const options: AttachWebSocketOptions =
      typeof pathOrOptions === 'string' ? { paths: [pathOrOptions] } : pathOrOptions;

    const allowedPaths = new Set(options.paths ?? [WEBSOCKET_NOTIFICATIONS_PATH, '/ws']);
    const heartbeatIntervalMs = options.heartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS;

    const wss = new WebSocketServer({ noServer: true });
    this.wss = wss;
    this.attachedServer = httpServer;

    this.upgradeHandler = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
      const requestPath = (req.url ?? '').split('?')[0] ?? '';
      if (!allowedPaths.has(requestPath)) {
        socket.destroy();
        return;
      }

      wss.handleUpgrade(req, socket, head, (ws: WebSocket) => {
        wss.emit('connection', ws, req);
      });
    };

    httpServer.on('upgrade', this.upgradeHandler);

    wss.on('connection', (socket: WebSocket, req: IncomingMessage) => {
      const clientId = randomUUID();
      const remoteAddress = req.socket.remoteAddress ?? 'unknown';
      const connectedPath = (req.url ?? WEBSOCKET_NOTIFICATIONS_PATH).split('?')[0] ?? WEBSOCKET_NOTIFICATIONS_PATH;

      this.aliveClients.set(socket, true);
      socket.on('pong', () => {
        this.aliveClients.set(socket, true);
      });

      logger.info('WebSocket client connected', {
        channel: 'websocket',
        clientId,
        remoteAddress,
        path: connectedPath,
        activeClients: wss.clients.size,
      });

      const welcomePayload: WebSocketBroadcastEnvelope<{
        clientId: string;
        path: string;
        heartbeatIntervalMs: number;
        activeClients: number;
      }> = {
        event: 'connection_established',
        data: {
          clientId,
          path: connectedPath,
          heartbeatIntervalMs,
          activeClients: wss.clients.size,
        },
        timestamp: new Date().toISOString(),
      };

      if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(welcomePayload));
      }

      socket.on('message', (raw: RawData) => {
        this.handleClientMessage(socket, clientId, raw);
      });

      socket.on('close', (code: number, reasonBuffer: Buffer) => {
        const reason = reasonBuffer.toString('utf8');
        logger.info('WebSocket client disconnected', {
          channel: 'websocket',
          clientId,
          code,
          reason: reason || undefined,
          activeClients: wss.clients.size,
        });
      });

      socket.on('error', (error: Error) => {
        logger.error('WebSocket client error', {
          channel: 'websocket',
          clientId,
          message: error.message,
          stack: error.stack,
        });
      });
    });

    wss.on('error', (error: Error) => {
      logger.error('WebSocketServer fatal error', {
        channel: 'websocket',
        message: error.message,
        stack: error.stack,
      });
    });

    // Mecanismo de Heartbeat (RFC 6455 ping/pong cada 30s) para liberar sockets inactivos
    this.heartbeatTimer = setInterval(() => {
      this.runHeartbeatSweep();
    }, heartbeatIntervalMs);
    this.heartbeatTimer.unref();

    logger.info('WebSocketGateway attached to HTTP server', {
      channel: 'websocket',
      paths: Array.from(allowedPaths),
      heartbeatIntervalMs,
    });

    return wss;
  }

  /**
   * Ejecuta un barrido Heartbeat (ping/pong): termina sockets que no respondieron
   * al ping previo y envía una nueva trama de control ping a los activos.
   */
  public runHeartbeatSweep(): { pinged: number; terminated: number } {
    if (!this.wss) {
      return { pinged: 0, terminated: 0 };
    }

    let pinged = 0;
    let terminated = 0;

    for (const client of this.wss.clients) {
      if (client.readyState !== WebSocket.OPEN) {
        continue;
      }

      if (this.aliveClients.get(client) === false) {
        logger.warn('Terminating unresponsive WebSocket client (heartbeat timeout)', {
          channel: 'websocket',
        });
        client.terminate();
        terminated += 1;
        continue;
      }

      this.aliveClients.set(client, false);
      client.ping();
      pinged += 1;
    }

    return { pinged, terminated };
  }

  /**
   * Difunde un evento tipado en formato JSON únicamente a los clientes
   * conectados cuyo estado sea WebSocket.OPEN (patrón Broadcasting).
   */
  public broadcast<T>(event: string, data: T): void {
    if (!this.wss) {
      return;
    }

    const envelope: WebSocketBroadcastEnvelope<T> = {
      event,
      data,
      timestamp: new Date().toISOString(),
    };
    const serialized = JSON.stringify(envelope);

    let deliveredCount = 0;
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
        deliveredCount += 1;
      }
    }

    logger.info('WebSocket broadcast dispatched', {
      channel: 'websocket',
      event,
      deliveredCount,
      totalClients: this.wss.clients.size,
    });
  }

  public getConnectedClientsCount(): number {
    if (!this.wss) {
      return 0;
    }
    let openCount = 0;
    for (const client of this.wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        openCount += 1;
      }
    }
    return openCount;
  }

  /**
   * Detiene el temporizador Heartbeat, desvincula el evento upgrade y cierra
   * ordenadamente las conexiones activas durante Graceful Shutdown o pruebas.
   */
  public async close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    if (this.attachedServer && this.upgradeHandler) {
      this.attachedServer.off('upgrade', this.upgradeHandler);
      this.attachedServer = null;
      this.upgradeHandler = null;
    }

    if (!this.wss) {
      return;
    }

    const serverToClose = this.wss;
    this.wss = null;

    for (const client of serverToClose.clients) {
      if (client.readyState === WebSocket.OPEN || client.readyState === WebSocket.CONNECTING) {
        client.close(1001, 'Server shutting down');
      }
    }

    await new Promise<void>((resolve, reject) => {
      serverToClose.close((error?: Error) => {
        if (error) {
          reject(error);
          return;
        }
        resolve();
      });
    });

    logger.info('WebSocketGateway closed cleanly', { channel: 'websocket' });
  }

  private handleClientMessage(socket: WebSocket, clientId: string, raw: RawData): void {
    const text = raw.toString('utf8');
    logger.info('WebSocket message received', {
      channel: 'websocket',
      clientId,
      bytes: Buffer.byteLength(text, 'utf8'),
    });

    try {
      const parsed: unknown = JSON.parse(text);
      if (typeof parsed === 'object' && parsed !== null) {
        const msg = parsed as InboundClientMessage;
        if (msg.event === 'ping' && socket.readyState === WebSocket.OPEN) {
          const pong: WebSocketBroadcastEnvelope<{ clientId: string }> = {
            event: 'pong',
            data: { clientId },
            timestamp: new Date().toISOString(),
          };
          socket.send(JSON.stringify(pong));
        }
      }
    } catch {
      // Tramas de texto plano no JSON se registran sin interrumpir la conexión
    }
  }
}
