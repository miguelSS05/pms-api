import dotenv from 'dotenv';
import { Server } from 'node:http';
import { createApp } from './app';

dotenv.config();

function resolvePort(): number {
  const rawPort = process.env['PORT'];
  if (!rawPort) {
    return 3000;
  }
  const parsed = Number.parseInt(rawPort, 10);
  if (Number.isNaN(parsed) || parsed < 1 || parsed > 65535) {
    return 3000;
  }
  return parsed;
}

const port = resolvePort();
const app = createApp();

// Single-process execution preserves consistent in-memory persistence for Milestone 1.
const server: Server = app.listen(port, () => {
  console.log(`PMS API server is running on http://localhost:${port}`);
  console.log(`Swagger UI available at http://localhost:${port}/api-docs`);
});

function gracefulShutdown(signal: string): void {
  console.log(`Received ${signal}. Closing HTTP server gracefully...`);
  server.close((err?: Error) => {
    if (err) {
      console.error('Error while closing server:', err);
      process.exit(1);
    }
    console.log('HTTP server closed gracefully.');
    process.exit(0);
  });
}

process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
