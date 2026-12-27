import { ConnectionOptions, Job, Worker } from 'bullmq';
import {
  getBullMqConnectionOptions,
  NightlyReportJobData,
  QUEUE_NAMES,
  QueueRegistry,
  ReportJobResult,
} from '../queues';
import { buildDeadLetterPayload } from './email.worker';

export interface ReportsWorkerDependencies {
  connection?: ConnectionOptions;
  queueRegistry?: QueueRegistry;
  concurrency?: number;
}

async function processReportJob(
  job: Job<NightlyReportJobData, ReportJobResult>,
): Promise<ReportJobResult> {
  await job.updateProgress(25);

  const failureRate = job.data.simulateFailureRate ?? 0;
  if (failureRate > 0 && Math.random() < failureRate) {
    throw new Error(
      `[REPORT_AUDIT_ERROR] Error transitorio generando reporte ${job.data.reportType} para ${job.data.reportDate}.`,
    );
  }

  // Simula agregación asíncrona de métricas de ocupación nocturna
  await new Promise<void>((resolve) => {
    setTimeout(resolve, 120);
  });
  await job.updateProgress(75);

  const totalRoomsAudited = 48;
  const occupiedRooms = 34;
  const occupancyPercent = Math.round((occupiedRooms / totalRoomsAudited) * 10000) / 100;

  await job.updateProgress(100);

  return {
    reportDate: job.data.reportDate,
    hotelId: job.data.hotelId,
    reportType: job.data.reportType,
    occupancyPercent,
    totalRoomsAudited,
    generatedAt: new Date().toISOString(),
  };
}

/**
 * Worker independiente para la cola reportsQueue (auditorías y reportes nocturnos).
 */
export function createReportsWorker(
  deps: ReportsWorkerDependencies = {},
): Worker<NightlyReportJobData, ReportJobResult> {
  const connection = deps.connection ?? getBullMqConnectionOptions();
  const queueRegistry = deps.queueRegistry ?? new QueueRegistry(connection);

  const worker = new Worker<NightlyReportJobData, ReportJobResult>(
    QUEUE_NAMES.REPORTS,
    processReportJob,
    {
      connection,
      concurrency: deps.concurrency ?? 2,
    },
  );

  worker.on('progress', (job, progress) => {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        component: 'ReportsWorker',
        event: 'progress',
        queue: QUEUE_NAMES.REPORTS,
        jobId: job.id,
        progress,
      }),
    );
  });

  worker.on('completed', (job, result) => {
    console.log(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        component: 'ReportsWorker',
        event: 'completed',
        queue: QUEUE_NAMES.REPORTS,
        jobId: job.id,
        reportType: result.reportType,
        occupancyPercent: result.occupancyPercent,
      }),
    );
  });

  worker.on('failed', (job, error) => {
    const maxAttempts = job?.opts.attempts ?? 2;
    const attemptsMade = job?.attemptsMade ?? 0;
    const exhausted = job !== undefined && attemptsMade >= maxAttempts;

    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        component: 'ReportsWorker',
        event: 'failed',
        queue: QUEUE_NAMES.REPORTS,
        jobId: job?.id ?? 'unknown',
        attemptsMade,
        maxAttempts,
        routedToDlq: exhausted,
        error: error.message,
      }),
    );

    if (exhausted && job) {
      const dlqData = buildDeadLetterPayload(QUEUE_NAMES.REPORTS, job, error);
      void queueRegistry.moveToDeadLetterQueue(dlqData);
    }
  });

  return worker;
}
