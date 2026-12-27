import { ConnectionOptions } from 'bullmq';
import { loadConfig, RedisConfig } from '../core/config';

/**
 * Construye las opciones de conexión centralizadas y tipadas hacia Redis para BullMQ.
 * Establece maxRetriesPerRequest: null conforme a los requisitos de bloqueo de workers de BullMQ.
 */
export function getBullMqConnectionOptions(
  overrides: Partial<RedisConfig> = {},
): ConnectionOptions {
  const base = loadConfig().redis;
  const host = overrides.host ?? base.host;
  const port = overrides.port ?? base.port;
  const password = overrides.password !== undefined ? overrides.password : base.password;

  return {
    host,
    port,
    ...(password ? { password } : {}),
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
  };
}
