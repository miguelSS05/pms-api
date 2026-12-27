import request from 'supertest';
import { AppBundle, createApp } from '../src/app';
import {
  BookingResource,
  BookingStatus,
  PaymentMethod,
} from '../src/components/bookings';
import { GuestResource } from '../src/components/guests';
import {
  PaginatedRoomsResource,
  PaginatedRoomsV2Resource,
  RoomResource,
  RoomStatus,
  RoomType,
} from '../src/components/rooms';
import { loadConfig } from '../src/core/config';
import { DatabaseConnection } from '../src/core/database';
import { signAccessToken } from '../src/middlewares/auth.middleware';

const HOTEL_UUID = '550e8400-e29b-41d4-a716-446655440000';

describe('OpenAPI 3.0, Swagger UI, HATEOAS (Richardson Nivel 3) y Versionado RFC 8594', () => {
  let appBundle: AppBundle;
  let adminToken: string;

  beforeAll(async () => {
    const config = loadConfig();
    const database = new DatabaseConnection({
      ...config.database,
      engine: 'in-memory',
      name: 'pms_in_memory_hateoas',
      closeDelayMs: 0,
    });
    await database.connect();

    appBundle = createApp({
      database,
      enableRequestLogger: false,
      enableQueues: false,
      globalRateLimit: { limit: 1000, windowMs: 15 * 60 * 1000 },
    });

    adminToken = signAccessToken({
      id: '00000000-0000-4000-8000-000000000001',
      email: 'admin@uas.edu.mx',
      role: 'SUPER_ADMIN',
      rights: ['*:*'],
    });
  });

  afterAll(async () => {
    await appBundle.database.close();
  });

  beforeEach(() => {
    appBundle.apiV1.resetAllStores();
  });

  describe('(a) Especificación OpenAPI 3.0 y Swagger UI en /api/docs', () => {
    it('sirve Swagger UI operativo con HTTP 200 en /api/docs/', async () => {
      const response = await request(appBundle.app).get('/api/docs/');
      expect(response.status).toBe(200);
      expect(response.headers['content-type']).toMatch(/text\/html/i);
      expect(response.text).toMatch(/Swagger UI/i);
    });

    it('expone docs/openapi.yaml en /api/docs.json con bearerAuth, 4 módulos y esquemas canónicos', async () => {
      const response = await request(appBundle.app).get('/api/docs.json');
      expect(response.status).toBe(200);

      const spec = response.body as {
        openapi: string;
        paths: Record<string, unknown>;
        components: {
          securitySchemes: Record<string, { type: string; scheme: string; bearerFormat: string }>;
          schemas: Record<string, unknown>;
        };
      };

      expect(spec.openapi).toBe('3.0.3');
      expect(spec.components.securitySchemes['bearerAuth']).toMatchObject({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      });

      expect(spec.components.schemas).toHaveProperty('Room');
      expect(spec.components.schemas).toHaveProperty('Booking');
      expect(spec.components.schemas).toHaveProperty('User');
      expect(spec.components.schemas).toHaveProperty('ErrorResponse');

      expect(spec.paths).toHaveProperty('/api/v1/auth/login');
      expect(spec.paths).toHaveProperty('/api/v1/rooms');
      expect(spec.paths).toHaveProperty('/api/v2/rooms');
      expect(spec.paths).toHaveProperty('/api/v1/bookings');
      expect(spec.paths).toHaveProperty('/api/v1/guests');
    });
  });

  describe('(b) Enlaces _links.self y paginación navegable HATEOAS', () => {
    it('incluye _links.self en consultas individuales de Room, Booking y Guest', async () => {
      const roomRes = await request(appBundle.app)
        .post('/api/v1/rooms')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          hotelId: HOTEL_UUID,
          number: '401',
          type: RoomType.DELUXE,
          floor: 4,
          capacity: 2,
          pricePerNight: 200,
        });
      expect(roomRes.status).toBe(201);
      const room = roomRes.body as RoomResource;

      const roomGet = await request(appBundle.app)
        .get(`/api/v1/rooms/${room.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(roomGet.status).toBe(200);
      expect((roomGet.body as RoomResource)._links['self']?.href).toBe(
        `/api/v1/rooms/${room.id}`,
      );

      const guestRes = await request(appBundle.app)
        .post('/api/v1/guests')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          firstName: 'Valeria',
          lastName: 'Castro',
          email: 'valeria.castro@pms.local',
          phone: '+52 667 123 4567',
          documentId: 'PAS-991022',
        });
      expect(guestRes.status).toBe(201);
      const guest = guestRes.body as GuestResource;
      expect(guest._links['self']?.href).toBe(`/api/v1/guests/${guest.id}`);

      const bookingRes = await request(appBundle.app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          hotelId: HOTEL_UUID,
          roomId: room.id,
          guestId: guest.id,
          guestName: 'Valeria Castro',
          guestEmail: 'valeria.castro@pms.local',
          guestsCount: 2,
          totalAmount: 400,
          checkInDate: '2026-09-10T15:00:00Z',
          checkOutDate: '2026-09-12T11:00:00Z',
        });
      expect(bookingRes.status).toBe(201);
      const booking = bookingRes.body as BookingResource;
      expect(booking._links['self']?.href).toBe(`/api/v1/bookings/${booking.id}`);
    });

    it('inyecta enlaces navegables first, prev, next y last en GET /api/v1/rooms?page=2&limit=2', async () => {
      for (let i = 1; i <= 5; i += 1) {
        const res = await request(appBundle.app)
          .post('/api/v1/rooms')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({
            hotelId: HOTEL_UUID,
            number: `50${i}`,
            type: RoomType.STANDARD,
            floor: 5,
            capacity: 2,
            pricePerNight: 100 + i * 10,
          });
        expect(res.status).toBe(201);
      }

      const page2 = await request(appBundle.app)
        .get('/api/v1/rooms?page=2&limit=2')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(page2.status).toBe(200);
      const body = page2.body as PaginatedRoomsResource;
      expect(body.data).toHaveLength(2);
      expect(body._links['self']?.href).toBe('/api/v1/rooms?page=2&limit=2');
      expect(body._links['first']?.href).toBe('/api/v1/rooms?page=1&limit=2');
      expect(body._links['prev']?.href).toBe('/api/v1/rooms?page=1&limit=2');
      expect(body._links['next']?.href).toBe('/api/v1/rooms?page=3&limit=2');
      expect(body._links['last']?.href).toBe('/api/v1/rooms?page=3&limit=2');
    });
  });

  describe('(c) Transición dinámica de affordances HATEOAS por estado', () => {
    it('adapta _links en Room al transicionar AVAILABLE -> OCCUPIED -> MAINTENANCE -> AVAILABLE', async () => {
      const created = await request(appBundle.app)
        .post('/api/v1/rooms')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          hotelId: HOTEL_UUID,
          number: '601',
          type: RoomType.SUITE,
          floor: 6,
          capacity: 4,
          pricePerNight: 300,
        });
      expect(created.status).toBe(201);
      const roomAvailable = created.body as RoomResource;

      // AVAILABLE -> debe incluir 'book' (POST) y omitir 'checkout' y 'complete_maintenance'
      expect(roomAvailable.status).toBe(RoomStatus.AVAILABLE);
      expect(roomAvailable._links['book']).toMatchObject({
        href: '/api/v1/bookings',
        method: 'POST',
      });
      expect(roomAvailable._links['checkout']).toBeUndefined();
      expect(roomAvailable._links['complete_maintenance']).toBeUndefined();

      // Transición a OCCUPIED -> debe incluir 'checkout' y omitir 'book'
      const occupiedRes = await request(appBundle.app)
        .patch(`/api/v1/rooms/${roomAvailable.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: RoomStatus.OCCUPIED });
      expect(occupiedRes.status).toBe(200);
      const roomOccupied = occupiedRes.body as RoomResource;
      expect(roomOccupied._links['checkout']).toMatchObject({
        href: `/api/v1/rooms/${roomAvailable.id}/checkout`,
        method: 'POST',
      });
      expect(roomOccupied._links['book']).toBeUndefined();

      // Transición a MAINTENANCE -> omite 'book' e incluye 'complete_maintenance'
      const maintRes = await request(appBundle.app)
        .patch(`/api/v1/rooms/${roomAvailable.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: RoomStatus.MAINTENANCE });
      expect(maintRes.status).toBe(200);
      const roomMaint = maintRes.body as RoomResource;
      expect(roomMaint._links['book']).toBeUndefined();
      expect(roomMaint._links['complete_maintenance']).toMatchObject({
        href: `/api/v1/rooms/${roomAvailable.id}/maintenance/complete`,
        method: 'POST',
      });

      // Ejecución del affordance complete_maintenance -> regresa a AVAILABLE con enlace 'book'
      const restoredRes = await request(appBundle.app)
        .post(`/api/v1/rooms/${roomAvailable.id}/maintenance/complete`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(restoredRes.status).toBe(200);
      const roomRestored = restoredRes.body as RoomResource;
      expect(roomRestored.status).toBe(RoomStatus.AVAILABLE);
      expect(roomRestored._links['book']).toBeDefined();
      expect(roomRestored._links['complete_maintenance']).toBeUndefined();
    });

    it('inyecta cancel y process_payment en CONFIRMED y los elimina al pasar a CANCELLED o COMPLETED', async () => {
      const payload = {
        hotelId: HOTEL_UUID,
        roomId: '550e8400-e29b-41d4-a716-446655440601',
        guestName: 'Elena Ruiz',
        guestEmail: 'elena.ruiz@pms.local',
        guestsCount: 2,
        totalAmount: 450,
        checkInDate: '2026-10-01T15:00:00Z',
        checkOutDate: '2026-10-03T11:00:00Z',
      };

      // Reserva 1: CONFIRMED -> CANCELLED
      const res1 = await request(appBundle.app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload);
      expect(res1.status).toBe(201);
      const booking1 = res1.body as BookingResource;
      expect(booking1.status).toBe(BookingStatus.CONFIRMED);
      expect(booking1._links['cancel']).toMatchObject({
        href: `/api/v1/bookings/${booking1.id}`,
        method: 'DELETE',
      });
      expect(booking1._links['process_payment']).toMatchObject({
        href: `/api/v1/bookings/${booking1.id}/payment`,
        method: 'POST',
      });

      const cancelRes = await request(appBundle.app)
        .delete(`/api/v1/bookings/${booking1.id}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(cancelRes.status).toBe(200);
      const cancelled = cancelRes.body as BookingResource;
      expect(cancelled.status).toBe(BookingStatus.CANCELLED);
      expect(cancelled._links['cancel']).toBeUndefined();
      expect(cancelled._links['process_payment']).toBeUndefined();

      // Reserva 2: CONFIRMED -> COMPLETED (vía process_payment)
      const res2 = await request(appBundle.app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload);
      expect(res2.status).toBe(201);
      const booking2 = res2.body as BookingResource;

      const payRes = await request(appBundle.app)
        .post(`/api/v1/bookings/${booking2.id}/payment`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ method: PaymentMethod.CARD, reference: 'TXN-2026-9981' });
      expect(payRes.status).toBe(200);
      const completed = payRes.body as BookingResource;
      expect(completed.status).toBe(BookingStatus.COMPLETED);
      expect(completed._links['cancel']).toBeUndefined();
      expect(completed._links['process_payment']).toBeUndefined();
    });
  });

  describe('(d) Versionado (/api/v1 vs /api/v2) y cabeceras RFC 8594', () => {
    it('emite Deprecation y Sunset en GET /api/v1/rooms y precios desglosados en GET /api/v2/rooms', async () => {
      const created = await request(appBundle.app)
        .post('/api/v1/rooms')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          hotelId: HOTEL_UUID,
          number: '701',
          type: RoomType.SUITE,
          floor: 7,
          capacity: 3,
          pricePerNight: 250,
        });
      expect(created.status).toBe(201);

      const v1Res = await request(appBundle.app)
        .get('/api/v1/rooms')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(v1Res.status).toBe(200);
      expect(v1Res.headers['deprecation']).toBe('@1761868800');
      expect(v1Res.headers['sunset']).toBe('Sat, 31 Oct 2026 23:59:59 GMT');
      expect(v1Res.headers['link']).toMatch(/<\/api\/v2\/rooms>; rel="successor-version"/);

      const v2Res = await request(appBundle.app)
        .get('/api/v2/rooms')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(v2Res.status).toBe(200);
      expect(v2Res.headers['deprecation']).toBeUndefined();
      expect(v2Res.headers['sunset']).toBeUndefined();

      const v2Body = v2Res.body as PaginatedRoomsV2Resource;
      expect(v2Body.data).toHaveLength(1);
      expect(v2Body.data[0]?.pricing).toEqual({
        currency: 'USD',
        baseAmount: 250,
        taxRate: 0.16,
        taxAmount: 40,
        totalAmount: 290,
      });
      expect(v2Body._links['self']?.href).toBe('/api/v2/rooms?page=1&limit=10');
    });
  });
});
