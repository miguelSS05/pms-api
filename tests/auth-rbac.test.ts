import assert from 'node:assert/strict';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import jwt from 'jsonwebtoken';
import { RoomRecord, RoomStatus, RoomType } from '../src/components/rooms';
import { PublicUser } from '../src/components/users';
import { loadConfig } from '../src/core/config';
import { DatabaseConnection } from '../src/core/database';
import { ProblemDetails } from '../src/core/errors';
import { PaginatedResponse } from '../src/core/validation';
import { AuthenticatedUser, signAccessToken } from '../src/middlewares/auth.middleware';
import { hasPermission } from '../src/middlewares/rbac.middleware';
import { createServer, ServerBundle } from '../src/server';

interface JsonFetchResult<T> {
  status: number;
  contentType: string;
  body: T;
}

const FORBIDDEN_DETAIL = 'No posee privilegios suficientes para ejecutar esta acción';

const USERS: Record<'SUPER_ADMIN' | 'ROOM_MANAGER' | 'HOUSEKEEPING' | 'GUEST' | 'AUDITOR', AuthenticatedUser> = {
  SUPER_ADMIN: {
    id: 'user-super-admin',
    email: 'admin@uas.edu.mx',
    role: 'SUPER_ADMIN',
    rights: ['*:*'],
  },
  ROOM_MANAGER: {
    id: 'user-room-manager',
    email: 'rooms.manager@pms.local',
    role: 'ROOM_MANAGER',
    rights: ['rooms:*'],
  },
  HOUSEKEEPING: {
    id: 'user-housekeeping',
    email: 'housekeeping@pms.local',
    role: 'HOUSEKEEPING',
    rights: ['rooms:read', 'rooms:status_update'],
  },
  GUEST: {
    id: 'user-guest',
    email: 'guest@pms.local',
    role: 'GUEST',
    rights: ['rooms:read'],
  },
  AUDITOR: {
    id: 'user-auditor',
    email: 'auditor@pms.local',
    role: 'AUDITOR',
    rights: ['users:read'],
  },
};

describe('JWT Authentication & RBAC Authorization Suite', () => {
  let serverBundle: ServerBundle;
  let httpServer: Server;
  let baseUrl: string;

  async function requestJson<T>(
    path: string,
    init?: RequestInit,
  ): Promise<JsonFetchResult<T>> {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    const contentType = response.headers.get('content-type') ?? '';
    const body = (await response.json()) as T;
    return { status: response.status, contentType, body };
  }

  function bearerHeaders(user: AuthenticatedUser): Record<string, string> {
    return {
      authorization: `Bearer ${signAccessToken(user)}`,
    };
  }

  function assertRfc7807(
    result: JsonFetchResult<ProblemDetails>,
    expectedStatus: number,
    expectedInstancePrefix: string,
  ): void {
    assert.equal(result.status, expectedStatus);
    assert.match(result.contentType, /application\/problem\+json/i);
    assert.equal(result.body.status, expectedStatus);
    assert.ok(result.body.type.startsWith('https://'));
    assert.ok(result.body.title.length > 0);
    assert.ok(result.body.detail.length > 0);
    assert.ok(result.body.instance.startsWith(expectedInstancePrefix));
  }

  before(async () => {
    const config = loadConfig();
    const database = new DatabaseConnection({
      ...config.database,
      engine: 'in-memory',
      name: 'pms_in_memory_rbac',
      closeDelayMs: 0,
    });
    await database.connect();

    serverBundle = createServer({
      database,
      enableRequestLogger: false,
      enableQueues: false,
    });

    await new Promise<void>((resolve) => {
      httpServer = serverBundle.app.listen(0, () => {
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
    await serverBundle.database.close();
  });

  beforeEach(() => {
    serverBundle.apiV1.resetAllStores();
  });

  describe('hasPermission() unit tests', () => {
    it('supports exact matches, resource wildcards, action wildcards, and *:*', () => {
      assert.equal(hasPermission(['rooms:status_update'], 'rooms:status_update'), true);
      assert.equal(hasPermission(['rooms:status_update'], 'rooms:create'), false);
      assert.equal(hasPermission(['rooms:*'], 'rooms:create'), true);
      assert.equal(hasPermission(['rooms:*'], 'rooms:status_update'), true);
      assert.equal(hasPermission(['rooms:*'], 'users:read'), false);
      assert.equal(hasPermission(['*:read'], 'users:read'), true);
      assert.equal(hasPermission(['*:read'], 'rooms:create'), false);
      assert.equal(hasPermission(['*:*'], 'users:read'), true);
      assert.equal(hasPermission(['*:*'], 'rooms:create'), true);
      assert.equal(hasPermission([], 'users:read'), false);
    });
  });

  describe('authenticateJWT middleware (HTTP 401 RFC 7807)', () => {
    it('rejects missing Authorization header, wrong scheme, and empty Bearer token', async () => {
      const noHeader = await requestJson<ProblemDetails>('/api/v1/users');
      assertRfc7807(noHeader, 401, '/api/v1/users');

      const wrongScheme = await requestJson<ProblemDetails>('/api/v1/users', {
        headers: { authorization: 'Basic dXNlcjpwYXNz' },
      });
      assertRfc7807(wrongScheme, 401, '/api/v1/users');

      const emptyBearer = await requestJson<ProblemDetails>('/api/v1/users', {
        headers: { authorization: 'Bearer   ' },
      });
      assertRfc7807(emptyBearer, 401, '/api/v1/users');
    });

    it('rejects corrupted, wrong-secret, expired, and non-HS256 tokens (alg restriction)', async () => {
      const { jwtSecret } = loadConfig();

      const corrupted = await requestJson<ProblemDetails>('/api/v1/users', {
        headers: { authorization: 'Bearer invalid.jwt.signature' },
      });
      assertRfc7807(corrupted, 401, '/api/v1/users');

      const wrongSecretToken = jwt.sign(USERS.SUPER_ADMIN, 'wrong-secret-key', {
        algorithm: 'HS256',
      });
      const wrongSecretRes = await requestJson<ProblemDetails>('/api/v1/users', {
        headers: { authorization: `Bearer ${wrongSecretToken}` },
      });
      assertRfc7807(wrongSecretRes, 401, '/api/v1/users');

      const expiredToken = signAccessToken(USERS.SUPER_ADMIN, { expiresIn: -10 });
      const expiredRes = await requestJson<ProblemDetails>('/api/v1/users', {
        headers: { authorization: `Bearer ${expiredToken}` },
      });
      assertRfc7807(expiredRes, 401, '/api/v1/users');

      // Disallowed algorithm HS512 (even with the valid JWT_SECRET) must be rejected
      const hs512Token = jwt.sign(USERS.SUPER_ADMIN, jwtSecret, {
        algorithm: 'HS512',
      });
      const hs512Res = await requestJson<ProblemDetails>('/api/v1/users', {
        headers: { authorization: `Bearer ${hs512Token}` },
      });
      assertRfc7807(hs512Res, 401, '/api/v1/users');

      // alg: none attack token must be rejected
      const algNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
        'base64url',
      );
      const algNonePayload = Buffer.from(JSON.stringify(USERS.SUPER_ADMIN)).toString('base64url');
      const algNoneRes = await requestJson<ProblemDetails>('/api/v1/users', {
        headers: { authorization: `Bearer ${algNoneHeader}.${algNonePayload}.` },
      });
      assertRfc7807(algNoneRes, 401, '/api/v1/users');
    });
  });

  describe('Protected PMS Routes & RBAC Matrix', () => {
    const HOTEL_ID = '550e8400-e29b-41d4-a716-446655440000';

    it('POST /api/v1/rooms requires rooms:create (allows SUPER_ADMIN & rooms:*, denies HOUSEKEEPING & GUEST)', async () => {
      const superAdminRes = await requestJson<RoomRecord>('/api/v1/rooms', {
        method: 'POST',
        headers: bearerHeaders(USERS.SUPER_ADMIN),
        body: JSON.stringify({
          hotelId: HOTEL_ID,
          number: '101',
          type: RoomType.DELUXE,
          floor: 1,
          capacity: 2,
          pricePerNight: 150,
        }),
      });
      assert.equal(superAdminRes.status, 201);
      assert.equal(superAdminRes.body.number, '101');
      assert.equal(superAdminRes.body.updatedBy, USERS.SUPER_ADMIN.id);

      const managerRes = await requestJson<RoomRecord>('/api/v1/rooms', {
        method: 'POST',
        headers: bearerHeaders(USERS.ROOM_MANAGER),
        body: JSON.stringify({
          hotelId: HOTEL_ID,
          number: '102',
          type: RoomType.SUITE,
          floor: 1,
          capacity: 4,
          pricePerNight: 280,
        }),
      });
      assert.equal(managerRes.status, 201);

      const housekeepingRes = await requestJson<ProblemDetails>('/api/v1/rooms', {
        method: 'POST',
        headers: bearerHeaders(USERS.HOUSEKEEPING),
        body: JSON.stringify({
          hotelId: HOTEL_ID,
          number: '103',
          type: RoomType.STANDARD,
          floor: 1,
          capacity: 2,
          pricePerNight: 95,
        }),
      });
      assertRfc7807(housekeepingRes, 403, '/api/v1/rooms');
      assert.equal(housekeepingRes.body.detail, FORBIDDEN_DETAIL);

      const guestRes = await requestJson<ProblemDetails>('/api/v1/rooms', {
        method: 'POST',
        headers: bearerHeaders(USERS.GUEST),
        body: JSON.stringify({
          hotelId: HOTEL_ID,
          number: '104',
          type: RoomType.STANDARD,
          floor: 1,
          capacity: 2,
          pricePerNight: 95,
        }),
      });
      assertRfc7807(guestRes, 403, '/api/v1/rooms');
      assert.equal(guestRes.body.detail, FORBIDDEN_DETAIL);
    });

    it('PATCH /api/v1/rooms/:id/status allows HOUSEKEEPING & SUPER_ADMIN, denies GUEST with HTTP 403', async () => {
      const created = await requestJson<RoomRecord>('/api/v1/rooms', {
        method: 'POST',
        headers: bearerHeaders(USERS.SUPER_ADMIN),
        body: JSON.stringify({
          hotelId: HOTEL_ID,
          number: '201',
          type: RoomType.DELUXE,
          floor: 2,
          capacity: 2,
          pricePerNight: 165,
        }),
      });
      const roomId = created.body.id;

      // HOUSEKEEPING has exact right 'rooms:status_update'
      const hkUpdate = await requestJson<RoomRecord>(`/api/v1/rooms/${roomId}/status`, {
        method: 'PATCH',
        headers: bearerHeaders(USERS.HOUSEKEEPING),
        body: JSON.stringify({ status: RoomStatus.MAINTENANCE }),
      });
      assert.equal(hkUpdate.status, 200);
      assert.equal(hkUpdate.body.status, RoomStatus.MAINTENANCE);
      assert.equal(hkUpdate.body.updatedBy, USERS.HOUSEKEEPING.id);

      // SUPER_ADMIN (*:*) can also update status
      const adminUpdate = await requestJson<RoomRecord>(`/api/v1/rooms/${roomId}/status`, {
        method: 'PATCH',
        headers: bearerHeaders(USERS.SUPER_ADMIN),
        body: JSON.stringify({ status: RoomStatus.AVAILABLE }),
      });
      assert.equal(adminUpdate.status, 200);
      assert.equal(adminUpdate.body.status, RoomStatus.AVAILABLE);

      // GUEST lacks rooms:status_update -> HTTP 403 RFC 7807
      const guestUpdate = await requestJson<ProblemDetails>(
        `/api/v1/rooms/${roomId}/status`,
        {
          method: 'PATCH',
          headers: bearerHeaders(USERS.GUEST),
          body: JSON.stringify({ status: RoomStatus.OCCUPIED }),
        },
      );
      assertRfc7807(guestUpdate, 403, `/api/v1/rooms/${roomId}/status`);
      assert.equal(guestUpdate.body.detail, FORBIDDEN_DETAIL);
    });

    it('GET /api/v1/users allows SUPER_ADMIN & users:read, strictly denies HOUSEKEEPING & GUEST with HTTP 403', async () => {
      const adminList = await requestJson<PaginatedResponse<PublicUser>>('/api/v1/users', {
        headers: bearerHeaders(USERS.SUPER_ADMIN),
      });
      assert.equal(adminList.status, 200);
      assert.ok(Array.isArray(adminList.body.data));

      const auditorList = await requestJson<PaginatedResponse<PublicUser>>('/api/v1/users', {
        headers: bearerHeaders(USERS.AUDITOR),
      });
      assert.equal(auditorList.status, 200);

      const hkDenied = await requestJson<ProblemDetails>('/api/v1/users', {
        headers: bearerHeaders(USERS.HOUSEKEEPING),
      });
      assertRfc7807(hkDenied, 403, '/api/v1/users');
      assert.equal(hkDenied.body.detail, FORBIDDEN_DETAIL);

      const guestDenied = await requestJson<ProblemDetails>('/api/v1/users', {
        headers: bearerHeaders(USERS.GUEST),
      });
      assertRfc7807(guestDenied, 403, '/api/v1/users');
      assert.equal(guestDenied.body.detail, FORBIDDEN_DETAIL);
    });
  });
});
