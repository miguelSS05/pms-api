import dotenv from 'dotenv';

dotenv.config();

export type DatabaseEngine = 'postgres' | 'in-memory';

export interface DatabaseConfig {
  engine: DatabaseEngine;
  host: string;
  port: number;
  username: string;
  password: string;
  name: string;
  synchronize: boolean;
  logging: boolean;
  poolSize: number;
  closeDelayMs: number;
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  shutdownTimeoutMs: number;
  jwtSecret: string;
  jwtExpiresIn: string;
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

function parseBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) {
    return fallback;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'true' || normalized === '1') {
    return true;
  }
  if (normalized === 'false' || normalized === '0') {
    return false;
  }
  return fallback;
}

function parseEngine(raw: string | undefined): DatabaseEngine {
  return raw?.trim().toLowerCase() === 'in-memory' ? 'in-memory' : 'postgres';
}

export function loadConfig(): AppConfig {
  return {
    port: parsePositiveInt(process.env['PORT'], 3000, 65535),
    nodeEnv: process.env['NODE_ENV'] ?? 'development',
    shutdownTimeoutMs: parsePositiveInt(process.env['SHUTDOWN_TIMEOUT_MS'], 10_000),
    jwtSecret: process.env['JWT_SECRET'] ?? 'pms-dev-jwt-secret-change-in-production-32chars',
    jwtExpiresIn: process.env['JWT_EXPIRES_IN'] ?? '1h',
    database: {
      engine: parseEngine(process.env['DB_ENGINE']),
      host: process.env['DB_HOST'] ?? 'localhost',
      port: parsePositiveInt(process.env['DB_PORT'], 5432, 65535),
      username: process.env['DB_USERNAME'] ?? 'pms_user',
      password: process.env['DB_PASSWORD'] ?? 'pms_password',
      name: process.env['DB_NAME'] ?? 'pms_db',
      synchronize: parseBoolean(process.env['DB_SYNCHRONIZE'], true),
      logging: parseBoolean(process.env['DB_LOGGING'], false),
      poolSize: parsePositiveInt(process.env['DB_POOL_SIZE'], 10, 100),
      closeDelayMs: parseNonNegativeInt(process.env['DB_CLOSE_DELAY_MS'], 150),
    },
  };
}
