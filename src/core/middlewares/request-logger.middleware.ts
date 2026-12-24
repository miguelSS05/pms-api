import { randomUUID } from 'node:crypto';
import { NextFunction, Request, Response } from 'express';

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startTime = process.hrtime.bigint();
  const existingRequestId = req.header('x-request-id');
  const requestId = existingRequestId && existingRequestId.trim().length > 0
    ? existingRequestId.trim()
    : randomUUID();

  res.setHeader('x-request-id', requestId);

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startTime) / 1_000_000;
    const timestamp = new Date().toISOString();
    console.log(
      `[HTTP] ${timestamp} [${requestId}] ${req.method} ${req.originalUrl} -> ${res.statusCode} (${durationMs.toFixed(2)}ms)`,
    );
  });

  next();
}
