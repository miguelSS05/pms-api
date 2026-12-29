import { randomUUID } from 'node:crypto';
import { IncomingMessage, Server as HttpServer } from 'node:http';
import { RawData, WebSocket, WebSocketServer } from 'ws';
import { logger } from '../utils/logger.util';

export const WEBSOCKET_PATH = '/ws';

export interface WebSocketBroadcastEnvelope<T = unknown> {
  event: string;
  data: T;
  timestamp: string;
}

interface InboundClientMessage {
  event?: string;
  data?: unknown;
}

/**
 * Gateway modular WebSocket (RFC 6455) basado en el patrón Singleton.
 * Se adjunta al servidor HTTP nativo de Node.js en la ruta dedicada `/ws`
 * compartiendo el mismo puerto TCP y gestiona el ciclo de vida de clientes
 * concurrentes con difusión masiva (Broadcasting) y trazabilidad en Winston.
 */
export class WebSocketGateway {
  private static instance: WebSocketGateway | null = null;
  private wss: WebSocketServer | null = null;

  private constructor() {}

  public static getInstance(): WebSocketGateway {
    if (!WebSocketGateway.instance) {
      WebSocketGateway.instance = new WebSocketGateway();
    }
    return WebSocketGateway.instance;
  }

  /**
   * Adjunta una instancia única de WebSocketServer al servidor HTTP nativo en `/ws`.
   */
  public attach(httpServer: HttpServer, path: string = WEBSOCKET_PATH): WebSocketServer {
    if (this.wss) {
      return this.wss;
    }

    const wss = new WebSocketServer({ server: httpServer, path });
    this.wss = wss;

    wss.on('connection', (socket: WebSocket, req: IncomingMessage) => {
      const clientId = randomUUID();
      const remoteAddress = req.socket.remoteAddress ?? 'unknown';

      logger.info('WebSocket client connected', {
        channel: 'websocket',
        clientId,
        remoteAddress,
        path,
        activeClients: wss.clients.size,
      });

      const welcomePayload: WebSocketBroadcastEnvelope<{
        clientId: string;
        path: string;
        activeClients: number;
      }> = {
        event: 'connection_established',
        data: {
          clientId,
          path,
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

    logger.info('WebSocketGateway attached to HTTP server', {
      channel: 'websocket',
      path,
    });

    return wss;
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
   * Cierra ordenadamente las conexiones activas y libera el servidor WebSocket
   * durante el protocolo Graceful Shutdown o la limpieza de pruebas.
   */
  public async close(): Promise<void> {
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
