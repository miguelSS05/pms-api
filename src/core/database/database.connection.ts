import { DatabaseConfig } from '../config';

export interface DatabasePoolStatus {
  engine: 'in-memory';
  name: string;
  connected: boolean;
  poolSize: number;
  activeConnections: number;
}

export class DatabaseConnection {
  private connected = false;
  private activeConnections = 0;

  constructor(private readonly config: DatabaseConfig) {}

  public async connect(): Promise<void> {
    if (this.connected) {
      return;
    }

    this.connected = true;
    this.activeConnections = this.config.poolSize;
    console.log(
      `[Database] Connection pool initialized (${this.config.engine}:${this.config.name}, poolSize=${this.config.poolSize}).`,
    );
  }

  public async close(): Promise<void> {
    if (!this.connected) {
      console.log('[Database] Connection pool is already closed.');
      return;
    }

    console.log(
      `[Database] Draining and closing ${this.activeConnections} pooled connection(s) for '${this.config.name}'...`,
    );

    if (this.config.closeDelayMs > 0) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, this.config.closeDelayMs);
      });
    }

    this.activeConnections = 0;
    this.connected = false;
    console.log('[Database] All database connections closed cleanly.');
  }

  public getStatus(): DatabasePoolStatus {
    return {
      engine: this.config.engine,
      name: this.config.name,
      connected: this.connected,
      poolSize: this.config.poolSize,
      activeConnections: this.activeConnections,
    };
  }
}
