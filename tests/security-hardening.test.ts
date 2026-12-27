import assert from 'node:assert/strict';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import { AppBundle, createApp } from '../src/app';
import { LoginResponse, PublicAuthAccount } from '../src/components/auth';
import { ReservationRecord } from '../src/components/reservations';
import { RoomRecord, RoomStatus, RoomType } from '../src/components/rooms';
import { loadConfig } from '../src/core/config';
import { DatabaseConnection } from '../src/core/database';
import { ProblemDetails } from '../src/core/errors';
import { signAccessToken } from '../src/middlewares/auth.middleware';

interface RawResponse<T> {
  status: number;
  headers: Headers;
  body: T;
}

const HOTEL_UUID = '550e8400-e29b-41d4-a716-446655440000';
const ROOM_UUID = '550e8400-e29b-41d4-a716-446655440101';

describe('Defensive Hardening Suite — Zod 422, Helmet, CORS Whitelist & Rate Limiting 429', () => {
  let appBundle: AppBundle;
  let httpServer: Server;
  let baseUrl: string;
  let adminToken: string;

  async function requestJson<T>(
    path: string,
    init?: RequestInit,
  ): Promise<RawResponse<T>> {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    const body = (await response.json()) as T;
    return { status: response.status, headers: response.headers, body };
  }

  function assertRfc7807(
    res: RawResponse<ProblemDetails>,
    expectedStatus: number,
    expectedInstancePrefix: string,
  ): void {
    assert.equal(res.status, expectedStatus);
    const contentType = res.headers.get('content-type') ?? '';
    assert.match(contentType, /application\/problem\+json/i);
    assert.equal(res.body.status, expectedStatus);
    assert.ok(res.body.type.startsWith('https://'));
    assert.ok(res.body.title.length > 0);
    assert.ok(res.body.detail.length > 0);
    assert.ok(res.body.instance.startsWith(expectedInstancePrefix));
  }

  before(async () => {
    const config = loadConfig();
    const database = new DatabaseConnection({
      ...config.database,
      engine: 'in-memory',
      name: 'pms_in_memory_hardening',
      closeDelayMs: 0,
    });
    await database.connect();

    appBundle = createApp({
      database,
      enableRequestLogger: false,
      enableQueues: false,
    });
    adminToken = signAccessToken({
      id: '00000000-0000-4000-8000-000000000001',
      email: 'admin@uas.edu.mx',
      role: 'SUPER_ADMIN',
      rights: ['*:*'],
    });

    await new Promise<void>((resolve) => {
      httpServer = appBundle.app.listen(0, () => {
        const address = httpServer.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err?: Error) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
    await appBundle.database.close();
  });

  beforeEach(() => {
    appBundle.apiV1.resetAllStores();
  });

  describe('1. Helmet Security Headers & Dynamic CORS Whitelist', () => {
    it('removes X-Powered-By and sets HSTS, Frameguard DENY, and CSP headers', async () => {
      const response = await fetch(`${baseUrl}/ping`);
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('x-powered-by'), null);

      const hsts = response.headers.get('strict-transport-security') ?? '';
      assert.match(hsts, /max-age=31536000/);
      assert.match(hsts, /includeSubDomains/i);

      assert.equal(response.headers.get('x-frame-options'), 'DENY');
      assert.ok((response.headers.get('content-security-policy') ?? '').includes("default-src 'self'"));
    });

    it('allows whitelisted CORS origin with credentials and exposes RateLimit-* headers', async () => {
      const response = await fetch(`${baseUrl}/api/v1/projects`, {
        headers: { origin: 'http://localhost:5173' },
      });
      assert.equal(response.status, 200);
      assert.equal(
        response.headers.get('access-control-allow-origin'),
        'http://localhost:5173',
      );
      assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
      const exposed = response.headers.get('access-control-expose-headers') ?? '';
      assert.match(exposed, /RateLimit-Limit/i);
      assert.match(exposed, /RateLimit-Remaining/i);
      assert.match(exposed, /Retry-After/i);
    });

    it('blocks non-whitelisted CORS origins with HTTP 403 RFC 7807', async () => {
      const res = await requestJson<ProblemDetails>('/api/v1/projects', {
        headers: { origin: 'https://evil-attacker.example' },
      });
      assertRfc7807(res, 403, '/api/v1/projects');
    });
  });

  describe('2. Strict Zod Schemas -> 201 Created & 422 Unprocessable Entity (RFC 7807)', () => {
    it('POST /api/v1/rooms creates room (201) and rejects invalid UUID, negative price, or Mass Assignment (422)', async () => {
      const ok = await requestJson<RoomRecord>('/api/v1/rooms', {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          hotelId: HOTEL_UUID,
          number: '305',
          type: RoomType.SUITE,
          floor: 3,
          capacity: 4,
          pricePerNight: 299.5,
          status: RoomStatus.AVAILABLE,
        }),
      });
      assert.equal(ok.status, 201);
      assert.equal(ok.body.hotelId, HOTEL_UUID);
      assert.equal(ok.body.pricePerNight, 299.5);

      const invalid = await requestJson<ProblemDetails>('/api/v1/rooms', {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          hotelId: 'not-a-uuid',
          number: '306',
          type: RoomType.STANDARD,
          floor: 3,
          capacity: 2,
          pricePerNight: -50,
          isAdminOverride: true,
        }),
      });
      assertRfc7807(invalid, 422, '/api/v1/rooms');
      assert.ok(invalid.body.errors?.some((e) => e.field === 'hotelId'));
      assert.ok(invalid.body.errors?.some((e) => e.field === 'pricePerNight'));
      assert.ok(invalid.body.errors?.some((e) => e.code === 'unrecognized_key'));
    });

    it('POST /api/v1/reservations creates valid reservation (201) and rejects illogical dates & Mass Assignment (422)', async () => {
      const ok = await requestJson<ReservationRecord>('/api/v1/reservations', {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          hotelId: HOTEL_UUID,
          roomId: ROOM_UUID,
          guestName: 'Elena Ruiz',
          guestEmail: 'elena.ruiz@pms.local',
          guestsCount: 2,
          checkInDate: '2026-07-10T15:00:00Z',
          checkOutDate: '2026-07-14T11:00:00Z',
        }),
      });
      assert.equal(ok.status, 201);
      assert.equal(ok.body.guestEmail, 'elena.ruiz@pms.local');

      // Illogical dates (checkOutDate <= checkInDate) + Mass Assignment field (totalPrice)
      const invalidDatesAndMassAssign = await requestJson<ProblemDetails>(
        '/api/v1/reservations',
        {
          method: 'POST',
          headers: { authorization: `Bearer ${adminToken}` },
          body: JSON.stringify({
            hotelId: HOTEL_UUID,
            roomId: ROOM_UUID,
            guestName: 'Elena Ruiz',
            guestEmail: 'elena.ruiz@pms.local',
            guestsCount: 2,
            checkInDate: '2026-07-15T15:00:00Z',
            checkOutDate: '2026-07-10T11:00:00Z',
            totalPrice: 0.01,
          }),
        },
      );
      assertRfc7807(invalidDatesAndMassAssign, 422, '/api/v1/reservations');
      assert.ok(
        invalidDatesAndMassAssign.body.errors?.some((e) => e.code === 'unrecognized_key'),
      );

      // Pure illogical date test ensuring exact Spanish message
      const illogicalOnly = await requestJson<ProblemDetails>('/api/v1/reservations', {
        method: 'POST',
        headers: { authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({
          hotelId: HOTEL_UUID,
          roomId: ROOM_UUID,
          guestName: 'Elena Ruiz',
          guestEmail: 'elena.ruiz@pms.local',
          guestsCount: 2,
          checkInDate: '2026-07-15T15:00:00Z',
          checkOutDate: '2026-07-15T15:00:00Z',
        }),
      });
      assertRfc7807(illogicalOnly, 422, '/api/v1/reservations');
      assert.ok(
        illogicalOnly.body.errors?.some(
          (e) =>
            e.message ===
            'La fecha de salida debe ser estrictamente posterior a la fecha de entrada',
        ),
      );
    });

    it('POST /api/v1/auth/register enforces RFC 5322 email, alphanumeric password >= 8, and blocks Mass Assignment (422)', async () => {
      const badRegister = await requestJson<ProblemDetails>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          firstName: 'Juan',
          lastName: 'Lopez',
          email: 'correo-invalido',
          password: 'onlyletters',
          role: 'SUPER_ADMIN',
        }),
      });
      assertRfc7807(badRegister, 422, '/api/v1/auth/register');
      assert.ok(badRegister.body.errors?.some((e) => e.field === 'email'));
      assert.ok(badRegister.body.errors?.some((e) => e.field === 'password'));
      assert.ok(badRegister.body.errors?.some((e) => e.code === 'unrecognized_key'));

      const okRegister = await requestJson<PublicAuthAccount>('/api/v1/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          firstName: 'Juan',
          lastName: 'Lopez',
          email: 'juan.lopez@uas.edu.mx',
          password: 'Password2026',
        }),
      });
      assert.equal(okRegister.status, 201);
      assert.equal(okRegister.body.role, 'GUEST');
      assert.equal('passwordHash' in okRegister.body, false);
    });
  });

  describe('3. Segmented Rate Limiting (HTTP 429 RFC 7807 + Retry-After)', () => {
    it('enforces strict login quota (5 attempts / 15 min) on POST /api/v1/auth/login returning HTTP 429 + Retry-After', async () => {
      const config = loadConfig();
      const db = new DatabaseConnection({
        ...config.database,
        engine: 'in-memory',
        name: 'pms_rate_limit_login',
        closeDelayMs: 0,
      });
      await db.connect();

      const limitedApp = createApp({
        database: db,
        enableRequestLogger: false,
        enableQueues: false,
        loginRateLimit: { limit: 5, windowMs: 15 * 60 * 1000 },
      });

      const srv = await new Promise<Server>((resolve) => {
        const s = limitedApp.app.listen(0, () => resolve(s));
      });
      const port = (srv.address() as AddressInfo).port;

      try {
        // Attempt 1: valid login succeeds (200 OK)
        const loginOk = await fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: 'admin@uas.edu.mx',
            password: process.env['SEED_ADMIN_PASSWORD'] ?? 'Admin123!',
          }),
        });
        assert.equal(loginOk.status, 200);
        const loginBody = (await loginOk.json()) as LoginResponse;
        assert.ok(loginBody.accessToken.length > 20);

        // Attempts 2..5: invalid password -> 401 Unauthorized
        for (let attempt = 2; attempt <= 5; attempt += 1) {
          const r = await fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              email: 'admin@uas.edu.mx',
              password: 'WrongPassword1',
            }),
          });
          assert.equal(r.status, 401);
        }

        // Attempt 6: exceeds quota -> 429 Too Many Requests (RFC 7807 + Retry-After)
        const throttled = await fetch(`http://127.0.0.1:${port}/api/v1/auth/login`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            email: 'admin@uas.edu.mx',
            password: 'WrongPassword1',
          }),
        });
        assert.equal(throttled.status, 429);
        assert.match(throttled.headers.get('content-type') ?? '', /application\/problem\+json/i);
        const retryAfter = Number.parseInt(throttled.headers.get('retry-after') ?? '0', 10);
        assert.ok(retryAfter > 0);
        const problem = (await throttled.json()) as ProblemDetails;
        assert.equal(problem.status, 429);
        assert.equal(problem.title, 'Too Many Requests');
        assert.equal(problem.instance, '/api/v1/auth/login');
      } finally {
        await new Promise<void>((resolve) => srv.close(() => resolve()));
        await db.close();
      }
    });

    it('enforces global API rate limiter on /api/* returning HTTP 429 RFC 7807 + Retry-After', async () => {
      const config = loadConfig();
      const db = new DatabaseConnection({
        ...config.database,
        engine: 'in-memory',
        name: 'pms_rate_limit_global',
        closeDelayMs: 0,
      });
      await db.connect();

      const limitedApp = createApp({
        database: db,
        enableRequestLogger: false,
        enableQueues: false,
        globalRateLimit: { limit: 3, windowMs: 15 * 60 * 1000 },
      });

      const srv = await new Promise<Server>((resolve) => {
        const s = limitedApp.app.listen(0, () => resolve(s));
      });
      const port = (srv.address() as AddressInfo).port;

      try {
        for (let i = 1; i <= 3; i += 1) {
          const res = await fetch(`http://127.0.0.1:${port}/api/v1/projects`);
          assert.equal(res.status, 200);
          assert.equal(res.headers.get('ratelimit-limit'), '3');
        }

        const blocked = await fetch(`http://127.0.0.1:${port}/api/v1/projects`);
        assert.equal(blocked.status, 429);
        assert.match(blocked.headers.get('content-type') ?? '', /application\/problem\+json/i);
        assert.ok(Number.parseInt(blocked.headers.get('retry-after') ?? '0', 10) > 0);
        const problem = (await blocked.json()) as ProblemDetails;
        assert.equal(problem.status, 429);
      } finally {
        await new Promise<void>((resolve) => srv.close(() => resolve()));
        await db.close();
      }
    });
  });
});
