import 'reflect-metadata';
import { startServer } from './server';

startServer().catch((error: unknown) => {
  console.error('[Bootstrap] Fatal startup error:', error);
  process.exit(1);
});
