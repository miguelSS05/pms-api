import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import {
  BookingEmailJobData,
  buildBookingEmailJobId,
  NightlyReportJobData,
  QueueRegistry,
} from '../src/queues';

const HOTEL_UUID = '550e8400-e29b-41d4-a716-446655440000';
const TOTAL_EMAIL_JOBS = 20;
const TOTAL_REPORT_JOBS = 5;
const FAILURE_PROBABILITY = 0.2;

async function simulateQueueLoad(): Promise<void> {
  const registry = new QueueRegistry();

  console.log('===============================================================');
  console.log(' PMS BullMQ Load Simulation — 25 Concurrent Jobs (20% Faults)');
  console.log('===============================================================');

  const startTime = process.hrtime.bigint();
  const createdBookingIds: string[] = [];

  const emailTasks: Array<Promise<{ jobId: string }>> = [];
  for (let i = 1; i <= TOTAL_EMAIL_JOBS; i += 1) {
    const bookingId = randomUUID();
    createdBookingIds.push(bookingId);

    // 2 trabajos con falla determinista garantizan demostrar reintentos agotados -> DLQ
    const forceFail = i === 19 || i === 20;

    const payload: BookingEmailJobData = {
      bookingId,
      hotelName: 'PMS Grand Hotel',
      guestName: `Huésped Demo #${i}`,
      guestEmail: `guest${i}@pms-demo.local`,
      roomNumber: `${100 + i}`,
      checkInDate: '2026-11-10T15:00:00Z',
      checkOutDate: '2026-11-13T11:00:00Z',
      totalAmount: 250 + i * 25,
      currency: 'USD',
      simulateFailureRate: forceFail ? 1 : FAILURE_PROBABILITY,
      forceFail,
    };

    emailTasks.push(registry.enqueueBookingConfirmationEmail(payload));
  }

  const reportTasks: Array<Promise<{ jobId: string }>> = [];
  for (let r = 1; r <= TOTAL_REPORT_JOBS; r += 1) {
    const reportPayload: NightlyReportJobData = {
      reportDate: `2026-11-0${r}`,
      hotelId: HOTEL_UUID,
      reportType: r % 2 === 0 ? 'REVENUE_SUMMARY' : 'OCCUPANCY_AUDIT',
      requestedBy: 'admin@uas.edu.mx',
      simulateFailureRate: FAILURE_PROBABILITY,
    };
    reportTasks.push(registry.enqueueNightlyReport(reportPayload));
  }

  const [emailResults, reportResults] = await Promise.all([
    Promise.all(emailTasks),
    Promise.all(reportTasks),
  ]);

  // Demostración de idempotencia: re-encolar el primer bookingId debe desduplicarse por jobId
  const firstBookingId = createdBookingIds[0] ?? randomUUID();
  const duplicateCheck = await registry.enqueueBookingConfirmationEmail({
    bookingId: firstBookingId,
    hotelName: 'PMS Grand Hotel',
    guestName: 'Huésped Demo #1 (Duplicado)',
    guestEmail: 'guest1@pms-demo.local',
    roomNumber: '101',
    checkInDate: '2026-11-10T15:00:00Z',
    checkOutDate: '2026-11-13T11:00:00Z',
    totalAmount: 275,
    currency: 'USD',
  });

  const enqueueDurationMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;

  console.log(
    `[LoadSim] Enqueued ${emailResults.length} email jobs + ${reportResults.length} report jobs = ${emailResults.length + reportResults.length} total jobs in ${enqueueDurationMs.toFixed(2)} ms.`,
  );
  console.log(
    `[LoadSim] Idempotency check -> expected jobId='${buildBookingEmailJobId(firstBookingId)}', returned='${duplicateCheck.jobId}'.`,
  );
  console.log(
    '[LoadSim] Retry policy -> attempts=3, exponential backoff delay=2000ms (2s -> 4s -> 8s) -> deadLetterQueue.',
  );
  console.log(
    '[LoadSim] Inspect live states (waiting, active, delayed, completed, failed, DLQ) at http://localhost:3000/api/admin/queues',
  );

  await registry.closeAll();
}

simulateQueueLoad().catch((error: unknown) => {
  console.error('[LoadSim] Fatal error enqueueing load simulation:', error);
  process.exit(1);
});
