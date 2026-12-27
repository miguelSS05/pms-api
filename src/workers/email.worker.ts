import { ConnectionOptions, Job, Worker } from 'bullmq';
import {
  BookingEmailJobData,
  DeadLetterJobData,
  EmailJobResult,
  getBullMqConnectionOptions,
  QUEUE_NAMES,
  QueueRegistry,
} from '../queues';
import { EmailDispatchResult, EmailService } from '../services/email.service';

export interface EmailSenderPort {
  sendBookingConfirmation(data: BookingEmailJobData): Promise<EmailDispatchResult>;
}

export interface EmailWorkerDependencies {
  connection?: ConnectionOptions;
  emailService?: EmailSenderPort;
  queueRegistry?: QueueRegistry;
  concurrency?: number;
}

export const EMAIL_WORKER_CONCURRENCY = 5;

/**
 * Procesa un trabajo de emailQueue: simula fallas transitorias si se solicita en pruebas
 * de carga, reporta progreso, despacha el correo HTML vía Nodemailer/Ethereal y devuelve métricas.
 */
export async function processEmailJob(
  job: Job<BookingEmailJobData, EmailJobResult>,
  emailService: EmailSenderPort,
): Promise<EmailJobResult> {
  await job.updateProgress(10);

  if (job.data.forceFail) {
    throw new Error(
      `[SMTP_PERMANENT_FAULT] Falla forzada en envío para reserva ${job.data.bookingId} (intento ${job.attemptsMade + 1}/${job.opts.attempts ?? 3}).`,
    );
  }

  const failureRate = job.data.simulateFailureRate ?? 0;
  if (failureRate > 0 && Math.random() < failureRate) {
    throw new Error(
      `[SMTP_TRANSIENT_ERROR] Timeout simulado en relay SMTP para reserva ${job.data.bookingId} (intento ${job.attemptsMade + 1}/${job.opts.attempts ?? 3}).`,
    );
  }

  await job.updateProgress(50);

  const dispatch = await emailService.sendBookingConfirmation(job.data);

  await job.updateProgress(100);

  return {
    bookingId: job.data.bookingId,
    messageId: dispatch.messageId,
    previewUrl: dispatch.previewUrl,
    smtpDurationMs: dispatch.smtpDurationMs,
    completedAt: new Date().toISOString(),
  };
}

/**
 * Construye el payload de diagnóstico completo para aislar un trabajo agotado en la DLQ.
 */
export function buildDeadLetterPayload(
  queueName: string,
  job: Job<unknown, unknown>,
  error: Error,
): DeadLetterJobData {
  return {
    originalQueue: queueName,
    originalJobId: String(job.id ?? 'unknown'),
    originalJobName: job.name,
    originalPayload: job.data,
    attemptsMade: job.attemptsMade,
    maxAttempts: job.opts.attempts ?? 3,
    errorMessage: error.message,
    stackTrace: error.stack ?? null,
    failedAt: new Date().toISOString(),
  };
}

/**
 * Crea el worker desacoplado de emailQueue con concurrencia 5, telemetría de ciclo de vida
 * (completed, failed, progress) y derivación automática hacia deadLetterQueue al agotar reintentos.
 */
export function createEmailWorker(
  deps: EmailWorkerDependencies = {},
): Worker<BookingEmailJobData, EmailJobResult> {
  const connection = deps.connection ?? getBullMqConnectionOptions();
  const emailService: EmailSenderPort = deps.emailService ?? new EmailService();
  const queueRegistry = deps.queueRegistry ?? new QueueRegistry(connection);
  const concurrency = deps.concurrency ?? EMAIL_WORKER_CONCURRENCY;

  const worker = new Worker<BookingEmailJobData, EmailJobResult>(
    QUEUE_NAMES.EMAIL,
    async (job) => processEmailJob(job, emailService),
    {
      connection,
      concurrency,
    },
  );

  worker.on('progress', (job, progress) => {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        component: 'EmailWorker',
        event: 'progress',
        queue: QUEUE_NAMES.EMAIL,
        jobId: job.id,
        attempt: job.attemptsMade + 1,
        progress,
      }),
    );
  });

  worker.on('completed', (job, result) => {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        component: 'EmailWorker',
        event: 'completed',
        queue: QUEUE_NAMES.EMAIL,
        jobId: job.id,
        bookingId: result.bookingId,
        attemptsMade: job.attemptsMade,
        smtpDurationMs: result.smtpDurationMs,
        messageId: result.messageId,
        previewUrl: result.previewUrl,
      }),
    );
  });

  worker.on('failed', (job, error) => {
    const timestamp = new Date().toISOString();
    const maxAttempts = job?.opts.attempts ?? 3;
    const attemptsMade = job?.attemptsMade ?? 0;
    const exhausted = job !== undefined && attemptsMade >= maxAttempts;

    console.error(
      JSON.stringify({
        timestamp,
        component: 'EmailWorker',
        event: 'failed',
        queue: QUEUE_NAMES.EMAIL,
        jobId: job?.id ?? 'unknown',
        attemptsMade,
        maxAttempts,
        routedToDlq: exhausted,
        error: error.message,
      }),
    );

    if (exhausted && job) {
      const dlqData = buildDeadLetterPayload(QUEUE_NAMES.EMAIL, job, error);
      void queueRegistry
        .moveToDeadLetterQueue(dlqData)
        .then(({ jobId }) => {
          console.warn(
            JSON.stringify({
              timestamp: new Date().toISOString(),
              component: 'EmailWorker',
              event: 'dlq_routed',
              dlqJobId: jobId,
              originalJobId: dlqData.originalJobId,
              attemptsMade: dlqData.attemptsMade,
            }),
          );
        })
        .catch((dlqErr: unknown) => {
          console.error('[EmailWorker] Failed to push job to deadLetterQueue:', dlqErr);
        });
    }
  });

  return worker;
}
