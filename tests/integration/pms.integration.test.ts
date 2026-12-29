import { expect } from 'chai';
import jwt from 'jsonwebtoken';
import sinon from 'sinon';
import request from 'supertest';
import { AppBundle, createApp } from '../../src/app';
import { BookingResource, BookingStatus, PaymentMethod } from '../../src/components/bookings';
import { loadConfig } from '../../src/core/config';
import { DatabaseConnection } from '../../src/core/database';
import { signAccessToken } from '../../src/middlewares/auth.middleware';
import {
  createRedisRateLimitStore,
  RedisCommandClient,
} from '../../src/middlewares/rate-limit.middleware';

const HOTEL_UUID = '550e8400-e29b-41d4-a716-446655440000';
const ROOM_UUID = '550e8400-e29b-41d4-a716-446655440101';
const MISSING_UUID = '550e8400-e29b-41d4-a716-446655449999';

function validBookingPayload(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    hotelId: HOTEL_UUID,
    roomId: ROOM_UUID,
    guestName: 'Mariana Salas',
    guestEmail: 'mariana.salas@pms.local',
    guestsCount: 2,
    totalAmount: 480,
    checkInDate: '2026-12-10T15:00:00.000Z',
    checkOutDate: '2026-12-13T11:00:00.000Z',
    ...overrides,
  };
}

describe('Integration | PMS Express Pipeline, HTTP Contracts & OWASP API4 Hardening', () => {
  let appBundle: AppBundle;
  let adminToken: string;
  let housekeepingToken: string;
  let expiredToken: string;

  before(async () => {
    const config = loadConfig();
    const database = new DatabaseConnection({
      ...config.database,
      engine: 'in-memory',
      name: 'pms_integration_test_db',
      closeDelayMs: 0,
    });
    await database.connect();

    appBundle = createApp({
      database,
      enableRequestLogger: true,
      enableQueues: false,
      enableRedisRateLimit: false,
      globalRateLimit: { limit: 500, windowMs: 60_000 },
      usersLoginRateLimit: { limit: 10, windowMs: 60_000 },
      bookingsRateLimit: { limit: 200, windowMs: 60_000 },
    });

    adminToken = signAccessToken({
      id: '00000000-0000-4000-8000-000000000001',
      email: 'admin@uas.edu.mx',
      role: 'SUPER_ADMIN',
      rights: ['*:*'],
    });

    housekeepingToken = signAccessToken({
      id: '00000000-0000-4000-8000-000000000002',
      email: 'housekeeping@pms.local',
      role: 'HOUSEKEEPING',
      rights: ['rooms:read', 'rooms:status_update'],
    });

    expiredToken = jwt.sign(
      {
        sub: '00000000-0000-4000-8000-000000000099',
        email: 'expired@pms.local',
        role: 'GUEST',
        rights: ['bookings:create'],
      },
      config.jwtSecret,
      { algorithm: 'HS256', expiresIn: -10 },
    );
  });

  after(async () => {
    sinon.restore();
    await appBundle.database.close();
  });

  beforeEach(() => {
    appBundle.apiV1.resetAllStores();
  });

  describe('1. Códigos de Estado HTTP Canónicos en /api/bookings', () => {
    it('retorna 201 Created ante una reserva válida con JWT autorizado', async () => {
      const response = await request(appBundle.app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validBookingPayload());

      expect(response.status).to.equal(201);
      const body = response.body as BookingResource;
      expect(body.id).to.be.a('string');
      expect(body.status).to.equal(BookingStatus.CONFIRMED);
      expect(body.guestName).to.equal('Mariana Salas');
      expect(body._links['self']?.href).to.equal(`/api/v1/bookings/${body.id}`);
      expect(response.headers['link']).to.include('rel="self"');
    });

    it('retorna 400 Bad Request (RFC 7807) ante esquema DTO Zod inválido o Mass Assignment', async () => {
      const invalidDatesRes = await request(appBundle.app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(
          validBookingPayload({
            checkInDate: '2026-12-15T15:00:00.000Z',
            checkOutDate: '2026-12-12T11:00:00.000Z',
          }),
        );

      expect(invalidDatesRes.status).to.equal(400);
      expect(invalidDatesRes.headers['content-type']).to.include('application/problem+json');
      expect(invalidDatesRes.body.status).to.equal(400);
      expect(invalidDatesRes.body.errors).to.be.an('array').with.length.greaterThan(0);

      const massAssignmentRes = await request(appBundle.app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validBookingPayload({ isAdminOverride: true }));

      expect(massAssignmentRes.status).to.equal(400);
      expect(massAssignmentRes.body.errors[0].code).to.equal('unrecognized_key');
    });

    it('retorna 401 Unauthorized ante petición sin JWT o con token expirado', async () => {
      const missingJwtRes = await request(appBundle.app)
        .post('/api/bookings')
        .send(validBookingPayload());

      expect(missingJwtRes.status).to.equal(401);
      expect(missingJwtRes.headers['content-type']).to.include('application/problem+json');
      expect(missingJwtRes.body.status).to.equal(401);

      const expiredJwtRes = await request(appBundle.app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${expiredToken}`)
        .send(validBookingPayload());

      expect(expiredJwtRes.status).to.equal(401);
      expect(expiredJwtRes.body.status).to.equal(401);
    });

    it('retorna 403 Forbidden ante token válido con rol sin permiso bookings:create', async () => {
      const response = await request(appBundle.app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${housekeepingToken}`)
        .send(validBookingPayload());

      expect(response.status).to.equal(403);
      expect(response.headers['content-type']).to.include('application/problem+json');
      expect(response.body.status).to.equal(403);
    });

    it('permite listar, consultar, pagar y cancelar reservas y retorna 404/409 apropiadamente', async () => {
      const createdRes = await request(appBundle.app)
        .post('/api/bookings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validBookingPayload());
      expect(createdRes.status).to.equal(201);
      const created = createdRes.body as BookingResource;

      const listRes = await request(appBundle.app)
        .get('/api/bookings?page=1&limit=10')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).to.equal(200);
      expect(listRes.body.data).to.have.lengthOf(1);

      const getRes = await request(appBundle.app)
        .get(`/api/bookings/${created.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(getRes.status).to.equal(200);
      expect(getRes.body.id).to.equal(created.id);

      const payRes = await request(appBundle.app)
        .post(`/api/bookings/${created.id}/payment`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ method: PaymentMethod.CARD, reference: 'TXN-88421' });
      expect(payRes.status).to.equal(200);
      expect(payRes.body.status).to.equal(BookingStatus.COMPLETED);

      const cancelAfterPayRes = await request(appBundle.app)
        .delete(`/api/bookings/${created.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(cancelAfterPayRes.status).to.equal(409);

      const missingRes = await request(appBundle.app)
        .get(`/api/bookings/${MISSING_UUID}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(missingRes.status).to.equal(404);
    });
  });

  describe('2. Cabeceras de Seguridad HTTP Inyectadas por Helmet y CORS', () => {
    it('inyecta X-Content-Type-Options: nosniff, HSTS, X-Frame-Options, CSP y oculta X-Powered-By', async () => {
      const response = await request(appBundle.app)
        .get('/health')
        .set('Origin', 'http://localhost:3000');

      expect(response.status).to.equal(200);
      expect(response.headers['x-content-type-options']).to.equal('nosniff');
      expect(response.headers['x-frame-options']).to.equal('DENY');
      expect(response.headers['strict-transport-security']).to.include('max-age=31536000');
      expect(response.headers['content-security-policy']).to.include("default-src 'self'");
      expect(response.headers['x-powered-by']).to.equal(undefined);
      expect(response.headers['access-control-allow-origin']).to.equal('http://localhost:3000');
    });

    it('rechaza orígenes CORS no incluidos en la lista blanca con 403 Forbidden', async () => {
      const response = await request(appBundle.app)
        .get('/ping')
        .set('Origin', 'https://evil-attacker.example');

      expect(response.status).to.equal(403);
      expect(response.headers['content-type']).to.include('application/problem+json');
    });
  });

  describe('3. Autenticación y Hardening OWASP API4 (HTTP 429 + Retry-After)', () => {
    it('emite HTTP 200 al autenticar en POST /api/users/login y HTTP 429 al exceder 10 req/min por IP', async () => {
      const okLogin = await request(appBundle.app)
        .post('/api/users/login')
        .send({ email: 'admin@uas.edu.mx', password: 'Admin123!' });

      expect(okLogin.status).to.equal(200);
      expect(okLogin.body.accessToken).to.be.a('string');
      expect(okLogin.headers['x-content-type-options']).to.equal('nosniff');

      // Consumir los 9 intentos restantes permitidos dentro de la ventana de 1 minuto (total 10)
      for (let i = 0; i < 9; i += 1) {
        const res = await request(appBundle.app)
          .post('/api/users/login')
          .send({ email: 'admin@uas.edu.mx', password: 'WrongPassword1!' });
        expect(res.status).to.equal(401);
      }

      // Petición #11 en la ventana de 1 minuto -> HTTP 429 Too Many Requests + Retry-After
      const throttled = await request(appBundle.app)
        .post('/api/users/login')
        .send({ email: 'admin@uas.edu.mx', password: 'WrongPassword1!' });

      expect(throttled.status).to.equal(429);
      expect(throttled.headers['content-type']).to.include('application/problem+json');
      expect(throttled.headers['retry-after']).to.be.a('string');
      expect(Number.parseInt(throttled.headers['retry-after'], 10)).to.be.greaterThan(0);
      expect(throttled.body.status).to.equal(429);
      expect(throttled.body.title).to.equal('Too Many Requests');
    });

    it('aplica límite general en /api/bookings devolviendo HTTP 429 con Retry-After al exceder cuota', async () => {
      const config = loadConfig();
      const isolatedDb = new DatabaseConnection({
        ...config.database,
        engine: 'in-memory',
        name: 'pms_rl_bookings_test',
        closeDelayMs: 0,
      });
      await isolatedDb.connect();

      const isolatedApp = createApp({
        database: isolatedDb,
        enableRequestLogger: false,
        enableQueues: false,
        enableRedisRateLimit: false,
        globalRateLimit: { limit: 100, windowMs: 60_000 },
        bookingsRateLimit: { limit: 3, windowMs: 60_000 },
      });

      try {
        for (let i = 0; i < 3; i += 1) {
          const res = await request(isolatedApp.app)
            .get('/api/bookings')
            .set('Authorization', `Bearer ${adminToken}`);
          expect(res.status).to.equal(200);
        }

        const blocked = await request(isolatedApp.app)
          .get('/api/bookings')
          .set('Authorization', `Bearer ${adminToken}`);

        expect(blocked.status).to.equal(429);
        expect(blocked.headers['retry-after']).to.be.a('string');
        expect(blocked.body.status).to.equal(429);
      } finally {
        await isolatedDb.close();
      }
    });

    it('integra rate-limit-redis (RedisStore) delegando comandos al cliente Redis tipado', async () => {
      const counters = new Map<string, number>();
      const fakeRedisClient: RedisCommandClient = {
        call: async (command: string, ...args: string[]): Promise<unknown> => {
          const upper = command.toUpperCase();
          if (upper === 'PING') {
            return 'PONG';
          }
          if (upper === 'SCRIPT' && args[0]?.toUpperCase() === 'LOAD') {
            return 'sha1-mock-increment-script';
          }
          if (upper === 'EVALSHA') {
            const key = args[2] ?? 'default';
            const next = (counters.get(key) ?? 0) + 1;
            counters.set(key, next);
            return [next, 60_000];
          }
          return 1;
        },
        quit: async (): Promise<string> => 'OK',
      };

      const store = createRedisRateLimitStore('pms:test:rl:', fakeRedisClient);
      const config = loadConfig();
      const isolatedDb = new DatabaseConnection({
        ...config.database,
        engine: 'in-memory',
        name: 'pms_redis_store_test',
        closeDelayMs: 0,
      });
      await isolatedDb.connect();

      const redisApp = createApp({
        database: isolatedDb,
        enableRequestLogger: false,
        enableQueues: false,
        enableRedisRateLimit: true,
        rateLimitRedisClient: fakeRedisClient,
        globalRateLimit: { limit: 100, windowMs: 60_000 },
        bookingsRateLimit: { limit: 2, windowMs: 60_000, store },
      });

      try {
        const r1 = await request(redisApp.app)
          .get('/api/bookings')
          .set('Authorization', `Bearer ${adminToken}`);
        const r2 = await request(redisApp.app)
          .get('/api/bookings')
          .set('Authorization', `Bearer ${adminToken}`);
        const r3 = await request(redisApp.app)
          .get('/api/bookings')
          .set('Authorization', `Bearer ${adminToken}`);

        expect(r1.status).to.equal(200);
        expect(r2.status).to.equal(200);
        expect(r3.status).to.equal(429);
        expect(r3.headers['retry-after']).to.be.a('string');

        const v1Health = await request(redisApp.app).get('/api/v1/health');
        expect(v1Health.status).to.equal(200);
        expect(v1Health.body.status).to.equal('ok');
        expect(v1Health.body.database.connected).to.equal(true);
        expect(v1Health.body.redis.connected).to.equal(true);
        expect(v1Health.body.redis.status).to.equal('PONG');
      } finally {
        await fakeRedisClient.quit();
        await isolatedDb.close();
      }
    });

    it('soporta registro en /api/v1/auth/register, documentación /api/docs.json y 404 RFC 7807', async () => {
      const registerRes = await request(appBundle.app).post('/api/v1/auth/register').send({
        firstName: 'Lucia',
        lastName: 'Ramirez',
        email: 'lucia.ramirez@pms.local',
        password: 'Password123!',
      });
      expect(registerRes.status).to.equal(201);
      expect(registerRes.body.email).to.equal('lucia.ramirez@pms.local');

      const docsRes = await request(appBundle.app).get('/api/docs.json');
      expect(docsRes.status).to.equal(200);

      const unknownRes = await request(appBundle.app).get('/api/v1/non-existent-route');
      expect(unknownRes.status).to.equal(404);
      expect(unknownRes.headers['content-type']).to.include('application/problem+json');
    });

    it('permite registrar y consultar pacientes en /api/v1/patients para persistencia Docker', async () => {
      const createRes = await request(appBundle.app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          firstName: 'Valeria',
          lastName: 'Cardenas',
          email: 'valeria.cardenas@pms.local',
          documentId: 'CURP-CARV950412',
          phone: '+52-667-555-0144',
          medicalRecordNumber: 'EXP-2026-0042',
        });

      expect(createRes.status).to.equal(201);
      expect(createRes.body.id).to.be.a('string');
      expect(createRes.body.medicalRecordNumber).to.equal('EXP-2026-0042');

      const listRes = await request(appBundle.app)
        .get('/api/v1/patients')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(listRes.status).to.equal(200);
      expect(listRes.body.data).to.have.lengthOf(1);

      const getRes = await request(appBundle.app)
        .get(`/api/v1/patients/${createRes.body.id as string}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(getRes.status).to.equal(200);
      expect(getRes.body.email).to.equal('valeria.cardenas@pms.local');
    });
  });
});
