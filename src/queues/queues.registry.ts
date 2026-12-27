import { ConnectionOptions, Job, Queue } from 'bullmq';
import {
  BookingEmailJobData,
  buildBookingEmailJobId,
  DeadLetterJobData,
  EMAIL_QUEUE_DEFAULT_JOB_OPTIONS,
  NightlyReportJobData,
  QUEUE_NAMES,
  REPORTS_QUEUE_DEFAULT_JOB_OPTIONS,
} from './queue.types';
import { getBullMqConnectionOptions } from './redis.connection';

export interface BookingEmailDispatcher {
  enqueueBookingConfirmationEmail(data: BookingEmailJobData): Promise<{ jobId: string }>;
}

/**
 * Registro centralizado de colas BullMQ del PMS:
 * - emailQueue: correos transaccionales con 3 reintentos, backoff exponencial (2000 ms) e idempotencia.
 * - reportsQueue: auditorías y reportes nocturnos de ocupación hotelera.
 * - deadLetterQueue (DLQ): aislamiento de trabajos agotados con metadatos completos de diagnóstico.
 */
export class QueueRegistry implements BookingEmailDispatcher {
  public readonly emailQueue: Queue<BookingEmailJobData>;
  public readonly reportsQueue: Queue<NightlyReportJobData>;
  public readonly deadLetterQueue: Queue<DeadLetterJobData>;

  constructor(connection: ConnectionOptions = getBullMqConnectionOptions()) {
    this.emailQueue = new Queue<BookingEmailJobData>(QUEUE_NAMES.EMAIL, {
      connection,
      defaultJobOptions: EMAIL_QUEUE_DEFAULT_JOB_OPTIONS,
    });

    this.reportsQueue = new Queue<NightlyReportJobData>(QUEUE_NAMES.REPORTS, {
      connection,
      defaultJobOptions: REPORTS_QUEUE_DEFAULT_JOB_OPTIONS,
    });

    this.deadLetterQueue = new Queue<DeadLetterJobData>(QUEUE_NAMES.DEAD_LETTER, {
      connection,
      defaultJobOptions: {
        attempts: 1,
        removeOnComplete: false,
        removeOnFail: false,
      },
    });
  }

  public async enqueueBookingConfirmationEmail(
    data: BookingEmailJobData,
  ): Promise<{ jobId: string }> {
    const jobId = buildBookingEmailJobId(data.bookingId);
    const job: Job<BookingEmailJobData> = await this.emailQueue.add(
      'booking-confirmation-email',
      data,
      {
        jobId,
        ...EMAIL_QUEUE_DEFAULT_JOB_OPTIONS,
      },
    );

    return { jobId: job.id ?? jobId };
  }

  public async enqueueNightlyReport(data: NightlyReportJobData): Promise<{ jobId: string }> {
    const jobId = `report-${data.hotelId}-${data.reportDate}-${data.reportType}`;
    const job: Job<NightlyReportJobData> = await this.reportsQueue.add(
      'nightly-occupancy-report',
      data,
      {
        jobId,
        ...REPORTS_QUEUE_DEFAULT_JOB_OPTIONS,
      },
    );

    return { jobId: job.id ?? jobId };
  }

  public async moveToDeadLetterQueue(data: DeadLetterJobData): Promise<{ jobId: string }> {
    const jobId = `dlq-${data.originalQueue}-${data.originalJobId}-${Date.now()}`;
    const job: Job<DeadLetterJobData> = await this.deadLetterQueue.add(
      'dead-letter-event',
      data,
      { jobId },
    );

    return { jobId: job.id ?? jobId };
  }

  public async closeAll(): Promise<void> {
    await Promise.all([
      this.emailQueue.close(),
      this.reportsQueue.close(),
      this.deadLetterQueue.close(),
    ]);
  }
}
