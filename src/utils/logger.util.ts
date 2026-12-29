import fs from 'node:fs';
import path from 'node:path';
import winston, { format, Logger, transports } from 'winston';

export const LOG_SERVICE_NAME = 'pms-backend';

export interface CreateAppLoggerOptions {
  nodeEnv?: string;
  logsDir?: string;
  level?: string;
  silent?: boolean;
}

/**
 * Construye una instancia estructurada de Winston con:
 * - Metadato global service: 'pms-backend'
 * - Marcas de tiempo ISO 8601 y captura de stack traces
 * - Transporte de consola independiente (legible en dev, JSON en producción)
 * - Archivos rotatorios logs/error.log (solo error) y logs/combined.log (todos los niveles)
 */
export function createAppLogger(options: CreateAppLoggerOptions = {}): Logger {
  const nodeEnv = options.nodeEnv ?? process.env['NODE_ENV'] ?? 'development';
  const isProduction = nodeEnv === 'production';
  const level = options.level ?? process.env['LOG_LEVEL'] ?? (isProduction ? 'info' : 'debug');
  const logsDir = options.logsDir ?? path.resolve(process.cwd(), 'logs');

  fs.mkdirSync(logsDir, { recursive: true });

  const jsonStructuredFormat = format.combine(
    format.timestamp(),
    format.errors({ stack: true }),
    format.json(),
  );

  const consoleDevFormat = format.combine(
    format.colorize(),
    format.timestamp(),
    format.errors({ stack: true }),
    format.printf((info) => {
      const ts = typeof info['timestamp'] === 'string' ? info['timestamp'] : new Date().toISOString();
      const service =
        typeof info['service'] === 'string' ? info['service'] : LOG_SERVICE_NAME;
      const msg = typeof info.message === 'string' ? info.message : JSON.stringify(info.message);
      const stack = typeof info['stack'] === 'string' ? `\n${info['stack']}` : '';
      return `${ts} [${service}] ${info.level}: ${msg}${stack}`;
    }),
  );

  return winston.createLogger({
    level,
    silent: options.silent ?? false,
    defaultMeta: {
      service: LOG_SERVICE_NAME,
      env: nodeEnv,
    },
    format: jsonStructuredFormat,
    transports: [
      new transports.Console({
        format: isProduction ? jsonStructuredFormat : consoleDevFormat,
      }),
      new transports.File({
        filename: path.join(logsDir, 'error.log'),
        level: 'error',
        format: jsonStructuredFormat,
        maxsize: 5 * 1024 * 1024, // 5 MB por archivo antes de rotar
        maxFiles: 5,
        tailable: true,
      }),
      new transports.File({
        filename: path.join(logsDir, 'combined.log'),
        format: jsonStructuredFormat,
        maxsize: 10 * 1024 * 1024, // 10 MB por archivo antes de rotar
        maxFiles: 5,
        tailable: true,
      }),
    ],
  });
}

export const logger: Logger = createAppLogger();
