import express from 'express';
import { Job } from 'bullmq';
import request from 'supertest';
import { AppBundle, createApp } from '../src/app';
import { BookingResource } from '../src/components/bookings';
import { loadConfig } from '../src/core/config';
import { DatabaseConnection } from '../src/core/database';
import { errorHandler } from '../src/core/middlewares';
import { adminPanelAuth } from '../src/middlewares/admin-auth.middleware';
import { signAccessToken } from '../src/middlewares/auth.middleware';
import {
  BookingEmailDispatcher,
  BookingEmailJobData,
  buildBookingEmailJobId,
  EMAIL_QUEUE_DEFAULT_JOB_OPTIONS,
  EmailJobResult,
  QUEUE_NAMES,
} from '../src/queues';
import { renderBookingConfirmationHtml } from '../src/services/email.service';
import {
  buildDeadLetterPayload,
  EMAIL_WORKER_CONCURRENCY,
  EmailSenderPort,
  processEmailJob,
} from '../src/workers/email.worker';

const HOTEL_UUID = '550e8400-e29b-41d4-a716-446655440000';
const ROOM_UUID = '550e8400-e29b-41d4-a716-446655440101';

describe('BullMQ Queues, Non-Blocking HTTP Latency (< 30 ms), Ethereal HTML & Admin Security', () => {
  let appBundle: AppBundle;
  let adminToken: string;
  let guestToken: string;
  const enqueuedJobs: Array<{ jobId: string; data: BookingEmailJobData }> = [];

  const slowSimulatedDispatcher: BookingEmailDispatcher = {
    async enqueueBookingConfirmationEmail(
      data: BookingEmailJobData,
    ): Promise<{ jobId: string }> {
      const jobId = buildBookingEmailJobId(data.bookingId);
      // Simula latencia SMTP / procesamiento lento del worker (400 ms) sin bloquear la respuesta HTTP
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 400);
      });
      enqueuedJobs.push({ jobId, data });
      return { jobId };
    },
  };

  beforeAll(async () => {
    const config = loadConfig();
    const database = new DatabaseConnection({
      ...config.database,
      engine: 'in-memory',
      name: 'pms_in_memory_queues_test',
      closeDelayMs: 0,
    });
    await database.connect();

    appBundle = createApp({
      database,
      enableRequestLogger: false,
      enableQueues: false,
      bookingEmailDispatcher: slowSimulatedDispatcher,
      globalRateLimit: { limit: 1000, windowMs: 15 * 60 * 1000 },
    });

    adminToken = signAccessToken({
      id: '00000000-0000-4000-8000-000000000001',
      email: 'admin@uas.edu.mx',
      role: 'SUPER_ADMIN',
      rights: ['*:*'],
    });

    guestToken = signAccessToken({
      id: '00000000-0000-4000-8000-000000000003',
      email: 'guest@pms.local',
      role: 'GUEST',
      rights: ['rooms:read', 'bookings:create'],
    });

    // Warm-up request para estabilizar el JIT antes de medir latencia
    await request(appBundle.app).get('/ping');
  });

  afterAll(async () => {
    await appBundle.database.close();
  });

  beforeEach(() => {
    enqueuedJobs.length = 0;
    appBundle.apiV1.resetAllStores();
  });

  describe('1. Desacoplamiento HTTP (< 30 ms) en POST /api/v1/bookings', () => {
    it('responde 201 Created en menos de 30 ms aunque el despacho asíncrono tarde 400 ms', async () => {
      const payload = {
        hotelId: HOTEL_UUID,
        roomId: ROOM_UUID,
        guestName: 'Sofia Navarro',
        guestEmail: 'sofia.navarro@pms.local',
        guestsCount: 2,
        totalAmount: 580,
        checkInDate: '2026-12-01T15:00:00Z',
        checkOutDate: '2026-12-04T11:00:00Z',
      };

      // Warm-up de la ruta POST /api/v1/bookings
      const warmup = await request(appBundle.app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload);
      expect(warmup.status).toBe(201);

      const start = process.hrtime.bigint();
      const response = await request(appBundle.app)
        .post('/api/v1/bookings')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(payload);
      const elapsedMs = Number(process.hrtime.bigint() - start) / 1_000_000;

      expect(response.status).toBe(201);
      expect(elapsedMs).toBeLessThan(30);

      const booking = response.body as BookingResource;
      expect(booking.id).toBeDefined();

      // Esperamos que finalice el dispatcher asíncrono simulado y verificamos el jobId idempotente
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 450);
      });
      const expectedJobId = buildBookingEmailJobId(booking.id);
      expect(enqueuedJobs.some((entry) => entry.jobId === expectedJobId)).toBe(true);
    });
  });

  describe('2. Configuración de Colas, Backoff Exponencial, HTML Responsivo y DLQ', () => {
    it('configura emailQueue con 3 intentos, backoff exponencial de 2000 ms, concurrencia 5 y jobId idempotente', () => {
      expect(EMAIL_QUEUE_DEFAULT_JOB_OPTIONS.attempts).toBe(3);
      expect(EMAIL_QUEUE_DEFAULT_JOB_OPTIONS.backoff).toEqual({
        type: 'exponential',
        delay: 2000,
      });
      expect(EMAIL_WORKER_CONCURRENCY).toBe(5);
      expect(buildBookingEmailJobId('abc-123')).toBe('booking-abc-123-email');
    });

    it('renderiza plantilla HTML responsiva con logo del hotel, fechas, habitación y monto total', () => {
      const html = renderBookingConfirmationHtml({
        bookingId: 'bk-9001',
        hotelName: 'PMS Grand Hotel',
        guestName: 'Elena Ruiz',
        guestEmail: 'elena@pms.local',
        roomNumber: '405',
        checkInDate: '2026-12-10T15:00:00Z',
        checkOutDate: '2026-12-12T11:00:00Z',
        totalAmount: 420.5,
        currency: 'USD',
      });

      expect(html).toContain('PMS GRAND HOTEL');
      expect(html).toContain('Elena Ruiz');
      expect(html).toContain('#405');
      expect(html).toContain('$420.50 USD');
      expect(html).toContain('2026-12-10 15:00 UTC');
      expect(html).toContain('2026-12-12 11:00 UTC');
    });

    it('procesa trabajos con reporte de progreso y genera payload de diagnóstico completo para la DLQ', async () => {
      const progressSteps: number[] = [];
      const mockJob = {
        id: 'booking-bk-1-email',
        name: 'booking-confirmation-email',
        attemptsMade: 0,
        opts: { attempts: 3 },
        data: {
          bookingId: 'bk-1',
          hotelName: 'PMS Grand Hotel',
          guestName: 'Elena Ruiz',
          guestEmail: 'elena@pms.local',
          roomNumber: '305',
          checkInDate: '2026-12-10T15:00:00Z',
          checkOutDate: '2026-12-12T11:00:00Z',
          totalAmount: 300,
          currency: 'USD',
        },
        updateProgress: async (value: number): Promise<void> => {
          progressSteps.push(value);
        },
      } as unknown as Job<BookingEmailJobData, EmailJobResult>;

      const mockSender: EmailSenderPort = {
        async sendBookingConfirmation() {
          return {
            messageId: '<test-msg@ethereal.email>',
            previewUrl: 'https://ethereal.email/message/mock-preview',
            smtpDurationMs: 145.2,
          };
        },
      };

      const result = await processEmailJob(mockJob, mockSender);
      expect(progressSteps).toEqual([10, 50, 100]);
      expect(result.previewUrl).toBe('https://ethereal.email/message/mock-preview');
      expect(result.smtpDurationMs).toBe(145.2);

      // Verificación de falla forzada y construcción de metadatos DLQ
      const failingJob = {
        ...mockJob,
        attemptsMade: 3,
        data: { ...mockJob.data, forceFail: true },
      } as unknown as Job<BookingEmailJobData, EmailJobResult>;

      await expect(processEmailJob(failingJob, mockSender)).rejects.toThrow(
        /SMTP_PERMANENT_FAULT/,
      );

      const dlqPayload = buildDeadLetterPayload(
        QUEUE_NAMES.EMAIL,
        failingJob,
        new Error('SMTP connection refused'),
      );
      expect(dlqPayload.originalQueue).toBe(QUEUE_NAMES.EMAIL);
      expect(dlqPayload.originalJobId).toBe('booking-bk-1-email');
      expect(dlqPayload.attemptsMade).toBe(3);
      expect(dlqPayload.maxAttempts).toBe(3);
      expect(dlqPayload.errorMessage).toBe('SMTP connection refused');
      expect(dlqPayload.stackTrace).toContain('SMTP connection refused');
    });
  });

  describe('3. Seguridad del Panel Administrativo /api/admin/queues (Bull-Board)', () => {
    it('exige Bearer JWT con rol ADMIN o HTTP Basic válido (401 sin credenciales, 403 para GUEST, 200 para ADMIN)', async () => {
      const adminTestApp = express();
      adminTestApp.get('/api/admin/queues', adminPanelAuth, (_req, res) => {
        res.status(200).json({ status: 'bull-board-ready' });
      });
      adminTestApp.use(errorHandler);

      const noAuth = await request(adminTestApp).get('/api/admin/queues');
      expect(noAuth.status).toBe(401);
      expect(noAuth.headers['www-authenticate']).toMatch(/Basic/i);

      const guestAuth = await request(adminTestApp)
        .get('/api/admin/queues')
        .set('Authorization', `Bearer ${guestToken}`);
      expect(guestAuth.status).toBe(403);

      const adminJwtAuth = await request(adminTestApp)
        .get('/api/admin/queues')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(adminJwtAuth.status).toBe(200);

      const { adminAuth } = loadConfig();
      const basicToken = Buffer.from(
        `${adminAuth.username}:${adminAuth.password}`,
      ).toString('base64');
      const basicAuth = await request(adminTestApp)
        .get('/api/admin/queues')
        .set('Authorization', `Basic ${basicToken}`);
      expect(basicAuth.status).toBe(200);
    });
  });
});
