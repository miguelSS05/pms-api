import { JobsOptions } from 'bullmq';

export const QUEUE_NAMES = {
  EMAIL: 'emailQueue',
  REPORTS: 'reportsQueue',
  DEAD_LETTER: 'deadLetterQueue',
} as const;

export interface BookingEmailJobData {
  bookingId: string;
  hotelName: string;
  guestName: string;
  guestEmail: string;
  roomNumber: string;
  checkInDate: string;
  checkOutDate: string;
  totalAmount: number;
  currency: string;
  /** Probabilidad de falla transitoria simulada (0..1) usada en pruebas de carga. */
  simulateFailureRate?: number;
  /** Fuerza falla determinista en todos los intentos para probar derivación hacia DLQ. */
  forceFail?: boolean;
}

export interface NightlyReportJobData {
  reportDate: string;
  hotelId: string;
  reportType: 'OCCUPANCY_AUDIT' | 'REVENUE_SUMMARY';
  requestedBy: string;
  simulateFailureRate?: number;
}

export interface DeadLetterJobData {
  originalQueue: string;
  originalJobId: string;
  originalJobName: string;
  originalPayload: unknown;
  attemptsMade: number;
  maxAttempts: number;
  errorMessage: string;
  stackTrace: string | null;
  failedAt: string;
}

export interface EmailJobResult {
  bookingId: string;
  messageId: string;
  previewUrl: string | null;
  smtpDurationMs: number;
  completedAt: string;
}

export interface ReportJobResult {
  reportDate: string;
  hotelId: string;
  reportType: string;
  occupancyPercent: number;
  totalRoomsAudited: number;
  generatedAt: string;
}

/**
 * Política de reintentos con retroceso exponencial para emailQueue:
 * 3 intentos máximos con espera base de 2000 ms (2s -> 4s -> 8s).
 */
export const EMAIL_QUEUE_DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 3,
  backoff: {
    type: 'exponential',
    delay: 2000,
  },
  removeOnComplete: false,
  removeOnFail: false,
};

export const REPORTS_QUEUE_DEFAULT_JOB_OPTIONS: JobsOptions = {
  attempts: 2,
  backoff: {
    type: 'exponential',
    delay: 3000,
  },
  removeOnComplete: false,
  removeOnFail: false,
};

/**
 * Genera el identificador idempotente de desduplicación para correos de reserva.
 */
export function buildBookingEmailJobId(bookingId: string): string {
  return `booking-${bookingId}-email`;
}
