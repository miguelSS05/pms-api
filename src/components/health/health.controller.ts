import { Request, Response } from 'express';
import { DatabaseConnection } from '../../core/database';
import { RedisCommandClient } from '../../middlewares/rate-limit.middleware';

export interface LivenessReport {
  status: 'alive' | 'shutting_down';
  pid: number;
  uptimeSeconds: number;
  eventLoopLagMs: number;
  memoryRssMb: number;
}

export interface SubsystemCheckReport {
  status: 'up' | 'down' | 'disabled';
  responseTimeMs: number;
  detail?: string;
}

export interface HealthCheckDependencies {
  database: DatabaseConnection;
  redisClient: RedisCommandClient | null;
  isShuttingDown: () => boolean;
  version?: string;
}

/**
 * Sonda de Vitalidad (Liveness): mide la latencia de planificación del Event Loop
 * mediante setImmediate y reloj monotónico de alta resolución (process.hrtime.bigint()).
 */
export async function measureEventLoopLagMs(): Promise<number> {
  const start = process.hrtime.bigint();
  await new Promise<void>((resolve) => setImmediate(resolve));
  const elapsedNs = Number(process.hrtime.bigint() - start);
  return Math.round((elapsedNs / 1_000_000) * 100) / 100;
}

/**
 * Controlador de observabilidad y salud (GET /api/v1/health y GET /health).
 * Ejecuta en paralelo las sondas de Vitalidad (Liveness) y Preparación (Readiness)
 * contra PostgreSQL (SELECT 1) y Redis (PING), respondiendo:
 * - HTTP 200 OK con tiempos de respuesta en milisegundos si todo está en línea.
 * - HTTP 503 Service Unavailable listando explícitamente los subsistemas fallidos.
 */
export class HealthController {
  private readonly version: string;

  constructor(private readonly deps: HealthCheckDependencies) {
    this.version = deps.version ?? '4.2.0';
  }

  public check = async (_req: Request, res: Response): Promise<void> => {
    const requestStart = process.hrtime.bigint();
    const shuttingDown = this.deps.isShuttingDown();

    // 1. Sonda de Vitalidad (Liveness): verifica respuesta del proceso y Event Loop
    const eventLoopLagMs = await measureEventLoopLagMs();
    const liveness: LivenessReport = {
      status: shuttingDown ? 'shutting_down' : 'alive',
      pid: process.pid,
      uptimeSeconds: Math.floor(process.uptime()),
      eventLoopLagMs,
      memoryRssMb: Math.round((process.memoryUsage().rss / (1024 * 1024)) * 100) / 100,
    };

    // 2. Sonda de Preparación (Readiness): PostgreSQL (SELECT 1) + Redis (PING)
    const [postgresCheck, redisCheck] = await Promise.all([
      this.checkPostgres(),
      this.checkRedis(),
    ]);

    const failedSubsystems: string[] = [];
    if (shuttingDown) {
      failedSubsystems.push('process-shutdown');
    }
    if (postgresCheck.status === 'down') {
      failedSubsystems.push('postgres');
    }
    if (redisCheck.status === 'down') {
      failedSubsystems.push('redis');
    }

    const totalResponseTimeMs =
      Math.round((Number(process.hrtime.bigint() - requestStart) / 1_000_000) * 100) / 100;
    const isHealthy = failedSubsystems.length === 0;
    const dbStatus = this.deps.database.getStatus();

    res.status(isHealthy ? 200 : 503).json({
      status: shuttingDown ? 'shutting_down' : isHealthy ? 'ok' : 'unhealthy',
      service: 'pms-backend',
      version: this.version,
      timestamp: new Date().toISOString(),
      responseTimeMs: totalResponseTimeMs,
      uptimeSeconds: liveness.uptimeSeconds,
      ...(failedSubsystems.length > 0 ? { failedSubsystems } : {}),
      liveness,
      readiness: {
        status: isHealthy ? 'ready' : 'not_ready',
        postgres: postgresCheck,
        redis: redisCheck,
      },
      // Compatibilidad retroactiva con clientes y pruebas de versiones previas
      database: {
        ...dbStatus,
        connected: postgresCheck.status === 'up',
      },
      redis: {
        enabled: redisCheck.status !== 'disabled',
        connected: redisCheck.status === 'up',
        status:
          redisCheck.status === 'up'
            ? 'PONG'
            : redisCheck.status === 'disabled'
              ? 'disabled'
              : 'disconnected',
      },
    });
  };

  private async checkPostgres(): Promise<SubsystemCheckReport> {
    const start = process.hrtime.bigint();
    const dbStatus = this.deps.database.getStatus();
    const dataSource = this.deps.database.getDataSource();

    if (dataSource && dataSource.isInitialized) {
      try {
        await dataSource.query('SELECT 1');
        return {
          status: 'up',
          responseTimeMs: this.elapsedMs(start),
          detail: 'SELECT 1 OK',
        };
      } catch (error: unknown) {
        return {
          status: 'down',
          responseTimeMs: this.elapsedMs(start),
          detail: error instanceof Error ? error.message : 'PostgreSQL query failed',
        };
      }
    }

    if (dbStatus.connected) {
      return {
        status: 'up',
        responseTimeMs: this.elapsedMs(start),
        detail: `${dbStatus.engine} pool connected`,
      };
    }

    return {
      status: 'down',
      responseTimeMs: this.elapsedMs(start),
      detail: 'Database connection is not initialized',
    };
  }

  private async checkRedis(): Promise<SubsystemCheckReport> {
    const start = process.hrtime.bigint();
    const redisClient = this.deps.redisClient;

    if (!redisClient) {
      return {
        status: 'disabled',
        responseTimeMs: 0,
        detail: 'Redis client disabled in current runtime configuration',
      };
    }

    try {
      const reply = await redisClient.call('PING');
      const isPong = String(reply).toUpperCase() === 'PONG';
      return {
        status: isPong ? 'up' : 'down',
        responseTimeMs: this.elapsedMs(start),
        detail: isPong ? 'PING -> PONG' : `Unexpected PING reply: ${String(reply)}`,
      };
    } catch (error: unknown) {
      return {
        status: 'down',
        responseTimeMs: this.elapsedMs(start),
        detail: error instanceof Error ? error.message : 'Redis PING failed',
      };
    }
  }

  private elapsedMs(start: bigint): number {
    return Math.round((Number(process.hrtime.bigint() - start) / 1_000_000) * 100) / 100;
  }
}
