import { expect } from 'chai';
import http, { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import request from 'supertest';
import WebSocket from 'ws';
import { AppBundle, createApp } from '../../src/app';
import { loadConfig } from '../../src/core/config';
import { DatabaseConnection } from '../../src/core/database';
import {
  WEBSOCKET_NOTIFICATIONS_PATH,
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

describe('Integration | WebSocketGateway (/ws/notifications), Heartbeat 30s & Clinical Appointments', () => {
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
    wsGateway.attach(httpServer, {
      paths: [WEBSOCKET_NOTIFICATIONS_PATH, '/ws'],
      heartbeatIntervalMs: 30_000,
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });

    const address = httpServer.address() as AddressInfo;
    wsUrl = `ws://127.0.0.1:${address.port}${WEBSOCKET_NOTIFICATIONS_PATH}`;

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

  it('difunde patient_admitted y appointment_scheduled simultáneamente a dos clientes en /ws/notifications', async () => {
    expect(WebSocketGateway.getInstance()).to.equal(wsGateway);

    const client1 = await connectClient(wsUrl);
    const client2 = await connectClient(wsUrl);

    try {
      expect(client1.welcome.event).to.equal('connection_established');
      expect(client1.welcome.data['path']).to.equal('/ws/notifications');
      expect(client1.welcome.data['heartbeatIntervalMs']).to.equal(30_000);
      expect(wsGateway.getConnectedClientsCount()).to.equal(2);

      // 1. Alta de paciente -> broadcast patient_admitted a ambos clientes
      const msg1Promise = waitForNextJsonMessage(client1.ws);
      const msg2Promise = waitForNextJsonMessage(client2.ws);

      const postPatientRes = await request(httpServer)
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

      expect(postPatientRes.status).to.equal(201);
      const [frame1, frame2] = await Promise.all([msg1Promise, msg2Promise]);

      expect(frame1.event).to.equal('patient_admitted');
      expect(frame2.event).to.equal('patient_admitted');
      expect(frame1.data['id']).to.equal(postPatientRes.body.id);
      expect(frame2.data['id']).to.equal(postPatientRes.body.id);

      // 2. Agendamiento de cita vía Clean Architecture /api/v1/appointments -> broadcast appointment_scheduled
      const appt1Promise = waitForNextJsonMessage(client1.ws);
      const appt2Promise = waitForNextJsonMessage(client2.ws);

      const postApptRes = await request(httpServer)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          patientId: postPatientRes.body.id as string,
          doctorName: 'Dra. Elena Ruiz',
          specialty: 'Cardiología',
          triageLevel: 'URGENT',
          scheduledAt: '2026-12-30T11:00:00.000Z',
          durationMinutes: 30,
        });

      expect(postApptRes.status).to.equal(201);
      const [aFrame1, aFrame2] = await Promise.all([appt1Promise, appt2Promise]);
      expect(aFrame1.event).to.equal('appointment_scheduled');
      expect(aFrame2.event).to.equal('appointment_scheduled');
      expect(aFrame1.data['id']).to.equal(postApptRes.body.id);

      // Listar y cancelar cita en /api/v1/appointments
      const listApptRes = await request(httpServer)
        .get('/api/v1/appointments')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listApptRes.status).to.equal(200);
      expect(listApptRes.body.total).to.equal(1);

      const cancelApptRes = await request(httpServer)
        .patch(`/api/v1/appointments/${postApptRes.body.id as string}/cancel`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(cancelApptRes.status).to.equal(200);
      expect(cancelApptRes.body.status).to.equal('CANCELLED');

      // Doble cancelación -> 409 Conflict; cita inexistente -> 404 Not Found
      const doubleCancelRes = await request(httpServer)
        .patch(`/api/v1/appointments/${postApptRes.body.id as string}/cancel`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(doubleCancelRes.status).to.equal(409);

      const missingApptRes = await request(httpServer)
        .patch('/api/v1/appointments/550e8400-e29b-41d4-a716-446655449999/cancel')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(missingApptRes.status).to.equal(404);

      // 3. Verificar Heartbeat (ping/pong RFC 6455), terminación de zombis y ping JSON bidireccional
      const sweep1 = wsGateway.runHeartbeatSweep();
      expect(sweep1.pinged).to.equal(2);
      expect(sweep1.terminated).to.equal(0);

      // Enviar mensaje no-JSON (texto plano) para verificar tolerancia del parser
      client1.ws.send('plain-text-heartbeat-note');

      const pongPromise = waitForNextJsonMessage(client1.ws);
      client1.ws.send(JSON.stringify({ event: 'ping' }));
      const pong = await pongPromise;
      expect(pong.event).to.equal('pong');

      // Segundo barrido inmediato sin esperar pong -> simula expiración de heartbeat en socket sin respuesta
      const sweep2 = wsGateway.runHeartbeatSweep();
      expect(sweep2.pinged + sweep2.terminated).to.equal(2);
    } finally {
      client1.ws.close();
      client2.ws.close();
      await new Promise<void>((resolve) => setTimeout(resolve, 60));
    }
  });
});
