import { expect } from 'chai';
import http, { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import WebSocket from 'ws';
import { AppBundle, createApp } from '../../src/app';
import { loadConfig } from '../../src/core/config';
import { DatabaseConnection } from '../../src/core/database';
import {
  WEBSOCKET_PATH,
  WebSocketBroadcastEnvelope,
  WebSocketGateway,
} from '../../src/gateways';
import { signAccessToken } from '../../src/middlewares/auth.middleware';

function waitForNextJsonMessage(
  ws: WebSocket,
  timeoutMs: number = 3000,
): Promise<WebSocketBroadcastEnvelope<Record<string, unknown>>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for WebSocket message after ${timeoutMs}ms`));
    }, timeoutMs);

    ws.once('message', (data) => {
      clearTimeout(timer);
      try {
        const parsed = JSON.parse(data.toString('utf8')) as WebSocketBroadcastEnvelope<
          Record<string, unknown>
        >;
        resolve(parsed);
      } catch (err) {
        reject(err);
      }
    });
  });
}

function connectClient(url: string): Promise<{
  ws: WebSocket;
  welcome: WebSocketBroadcastEnvelope<Record<string, unknown>>;
}> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const welcomePromise = waitForNextJsonMessage(ws);

    ws.once('error', (err) => reject(err));
    ws.once('open', () => {
      welcomePromise
        .then((welcome) => resolve({ ws, welcome }))
        .catch((err) => reject(err));
    });
  });
}

describe('Integration | WebSocketGateway (RFC 6455) & Broadcasting en Tiempo Real', () => {
  let appBundle: AppBundle;
  let httpServer: Server;
  let wsGateway: WebSocketGateway;
  let wsUrl: string;
  let adminToken: string;

  before(async () => {
    const config = loadConfig();
    const database = new DatabaseConnection({
      ...config.database,
      engine: 'in-memory',
      name: 'pms_ws_integration_test',
      closeDelayMs: 0,
    });
    await database.connect();

    appBundle = createApp({
      database,
      enableRequestLogger: false,
      enableQueues: false,
      enableRedisRateLimit: false,
      globalRateLimit: { limit: 500, windowMs: 60_000 },
    });

    httpServer = http.createServer(appBundle.app);
    wsGateway = WebSocketGateway.getInstance();
    wsGateway.attach(httpServer, WEBSOCKET_PATH);

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });

    const address = httpServer.address() as AddressInfo;
    wsUrl = `ws://127.0.0.1:${address.port}${WEBSOCKET_PATH}`;

    adminToken = signAccessToken({
      id: '00000000-0000-4000-8000-000000000001',
      email: 'admin@uas.edu.mx',
      role: 'SUPER_ADMIN',
      rights: ['*:*'],
    });
  });

  after(async () => {
    await wsGateway.close();
    await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    await appBundle.database.close();
  });

  beforeEach(() => {
    appBundle.apiV1.resetAllStores();
  });

  it('mantiene una única instancia Singleton y difunde patient_admitted simultáneamente a dos clientes WebSocket', async () => {
    expect(WebSocketGateway.getInstance()).to.equal(wsGateway);

    const client1 = await connectClient(wsUrl);
    const client2 = await connectClient(wsUrl);

    try {
      expect(client1.welcome.event).to.equal('connection_established');
      expect(client2.welcome.event).to.equal('connection_established');
      expect(wsGateway.getConnectedClientsCount()).to.equal(2);

      // Registrar escucha simultánea en ambos clientes antes del POST HTTP
      const msg1Promise = waitForNextJsonMessage(client1.ws);
      const msg2Promise = waitForNextJsonMessage(client2.ws);

      const postRes = await request(httpServer)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          firstName: 'Mateo',
          lastName: 'Ramirez',
          email: 'mateo.ramirez@pms.local',
          documentId: 'CURP-RAMM940218',
          phone: '+52-667-555-0192',
          medicalRecordNumber: 'EXP-WS-2026-01',
        });

      expect(postRes.status).to.equal(201);

      const [frame1, frame2] = await Promise.all([msg1Promise, msg2Promise]);

      expect(frame1.event).to.equal('patient_admitted');
      expect(frame2.event).to.equal('patient_admitted');
      expect(frame1.data['id']).to.equal(postRes.body.id);
      expect(frame2.data['id']).to.equal(postRes.body.id);
      expect(frame1.data['medicalRecordNumber']).to.equal('EXP-WS-2026-01');
      expect(frame2.data['email']).to.equal('mateo.ramirez@pms.local');
      expect(frame1.timestamp).to.be.a('string');

      // Verificar comunicación bidireccional ping -> pong
      const pongPromise = waitForNextJsonMessage(client1.ws);
      client1.ws.send(JSON.stringify({ event: 'ping' }));
      const pong = await pongPromise;
      expect(pong.event).to.equal('pong');
    } finally {
      client1.ws.close();
      client2.ws.close();
      await new Promise<void>((resolve) => setTimeout(resolve, 60));
    }
  });
});
