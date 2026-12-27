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

export interface RateLimitConfig {
  windowMs: number;
  globalMax: number;
  loginMax: number;
}

export interface RedisConfig {
  enabled: boolean;
  host: string;
  port: number;
  password: string | undefined;
}

export interface AdminBasicAuthConfig {
  username: string;
  password: string;
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  shutdownTimeoutMs: number;
  jwtSecret: string;
  jwtExpiresIn: string;
  clientOriginWhitelist: string[];
  rateLimit: RateLimitConfig;
  redis: RedisConfig;
  adminAuth: AdminBasicAuthConfig;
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

function parseWhitelist(raw: string | undefined): string[] {
  if (!raw || raw.trim().length === 0) {
    return ['http://localhost:3000', 'http://localhost:5173', 'http://127.0.0.1:3000'];
  }
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
}

export function loadConfig(): AppConfig {
  return {
    port: parsePositiveInt(process.env['PORT'], 3000, 65535),
    nodeEnv: process.env['NODE_ENV'] ?? 'development',
    shutdownTimeoutMs: parsePositiveInt(process.env['SHUTDOWN_TIMEOUT_MS'], 10_000),
    jwtSecret: process.env['JWT_SECRET'] ?? 'pms-dev-jwt-secret-change-in-production-32chars',
    jwtExpiresIn: process.env['JWT_EXPIRES_IN'] ?? '1h',
    clientOriginWhitelist: parseWhitelist(process.env['CLIENT_ORIGIN_WHITELIST']),
    rateLimit: {
      windowMs: parsePositiveInt(process.env['RATE_LIMIT_WINDOW_MS'], 15 * 60 * 1000),
      globalMax: parsePositiveInt(process.env['RATE_LIMIT_GLOBAL_MAX'], 100),
      loginMax: parsePositiveInt(process.env['RATE_LIMIT_LOGIN_MAX'], 5),
    },
    redis: {
      enabled: parseBoolean(process.env['QUEUES_ENABLED'], true),
      host: process.env['REDIS_HOST'] ?? 'localhost',
      port: parsePositiveInt(process.env['REDIS_PORT'], 6379, 65535),
      password:
        process.env['REDIS_PASSWORD'] && process.env['REDIS_PASSWORD'].trim().length > 0
          ? process.env['REDIS_PASSWORD']
          : undefined,
    },
    adminAuth: {
      username: process.env['ADMIN_BASIC_USER'] ?? 'admin',
      password: process.env['ADMIN_BASIC_PASSWORD'] ?? 'Admin123!',
    },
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
