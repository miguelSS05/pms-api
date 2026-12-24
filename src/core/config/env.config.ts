import dotenv from 'dotenv';

dotenv.config();

export interface DatabaseConfig {
  engine: 'in-memory';
  host: string;
  port: number;
  name: string;
  poolSize: number;
  closeDelayMs: number;
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  shutdownTimeoutMs: number;
  database: DatabaseConfig;
}

function parsePositiveInt(raw: string | undefined, fallback: number, max?: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed < 1) {
    return fallback;
  }
  if (max !== undefined && parsed > max) {
    return fallback;
  }
  return parsed;
}

function parseNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (!raw) {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (Number.isNaN(parsed) || parsed < 0) {
    return fallback;
  }
  return parsed;
}

export function loadConfig(): AppConfig {
  return {
    port: parsePositiveInt(process.env['PORT'], 3000, 65535),
    nodeEnv: process.env['NODE_ENV'] ?? 'development',
    shutdownTimeoutMs: parsePositiveInt(process.env['SHUTDOWN_TIMEOUT_MS'], 10_000),
    database: {
      engine: 'in-memory',
      host: process.env['DB_HOST'] ?? 'localhost',
      port: parsePositiveInt(process.env['DB_PORT'], 5432, 65535),
      name: process.env['DB_NAME'] ?? 'pms_in_memory',
      poolSize: parsePositiveInt(process.env['DB_POOL_SIZE'], 10, 100),
      closeDelayMs: parseNonNegativeInt(process.env['DB_CLOSE_DELAY_MS'], 150),
    },
  };
}
