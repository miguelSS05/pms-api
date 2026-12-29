import { expect } from 'chai';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sinon from 'sinon';
import request from 'supertest';
import { z } from 'zod';
import { NotFoundError } from '../../src/core/errors';
import { errorHandler } from '../../src/core/middlewares';
import { createAppLogger, LOG_SERVICE_NAME, logger } from '../../src/utils/logger.util';

describe('Unit | Winston Structured Logger & Express ErrorHandler Integration', () => {
  afterEach(() => {
    sinon.restore();
  });

  it('crea logger estructurado en formato JSON con service="pms-backend", timestamp ISO y archivos rotatorios', async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-logger-test-'));

    try {
      const prodLogger = createAppLogger({
        nodeEnv: 'production',
        logsDir: tmpDir,
        level: 'info',
      });

      expect(prodLogger.defaultMeta).to.deep.include({ service: LOG_SERVICE_NAME });
      expect(prodLogger.transports).to.have.lengthOf(3);

      prodLogger.info('Health probe checked', { probe: 'postgres' });
      prodLogger.error('Simulated database failure', { code: 'ECONNREFUSED' });

      // Esperar brevemente a que los streams de archivo escriban en disco
      await new Promise<void>((resolve) => setTimeout(resolve, 120));
      prodLogger.close();

      const errorLogPath = path.join(tmpDir, 'error.log');
      const combinedLogPath = path.join(tmpDir, 'combined.log');

      expect(fs.existsSync(errorLogPath)).to.equal(true);
      expect(fs.existsSync(combinedLogPath)).to.equal(true);

      const errorLines = fs.readFileSync(errorLogPath, 'utf8').trim().split('\n');
      const errorEntry = JSON.parse(errorLines[0] ?? '{}') as Record<string, unknown>;
      expect(errorEntry['service']).to.equal('pms-backend');
      expect(errorEntry['level']).to.equal('error');
      expect(errorEntry['message']).to.equal('Simulated database failure');
      expect(errorEntry['timestamp']).to.be.a('string');

      const combinedContent = fs.readFileSync(combinedLogPath, 'utf8');
      expect(combinedContent).to.include('Health probe checked');
      expect(combinedContent).to.include('Simulated database failure');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('crea logger en modo desarrollo con formato legible en consola sin errores', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pms-logger-dev-'));
    try {
      const devLogger = createAppLogger({
        nodeEnv: 'development',
        logsDir: tmpDir,
        silent: true,
      });
      devLogger.debug('Development debug log', { module: 'pm2' });
      expect(devLogger.level).to.equal('debug');
      devLogger.close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('interconecta errorHandler de Express con Winston (warn para 4xx, error para 500, Zod y JSON malformado)', async () => {
    const warnStub = sinon.stub(logger, 'warn');
    const errorStub = sinon.stub(logger, 'error');

    const testApp = express();
    testApp.use(express.json());

    testApp.get('/err-404', (_req, _res, next) => {
      next(new NotFoundError('Resource missing in unit test'));
    });

    testApp.get('/err-zod', (_req, _res, next) => {
      const result = z.object({ count: z.number() }).safeParse({ count: 'abc' });
      if (!result.success) {
        next(result.error);
      }
    });

    testApp.post('/err-json', (_req, res) => {
      res.status(200).json({ ok: true });
    });

    testApp.get('/err-500', (_req, _res, next) => {
      next(new Error('Unexpected crash in worker'));
    });

    testApp.use(errorHandler);

    const res404 = await request(testApp).get('/err-404');
    expect(res404.status).to.equal(404);

    const resZod = await request(testApp).get('/err-zod');
    expect(resZod.status).to.equal(400);

    const resJson = await request(testApp)
      .post('/err-json')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(resJson.status).to.equal(400);

    const res500 = await request(testApp).get('/err-500');
    expect(res500.status).to.equal(500);

    expect(warnStub.callCount).to.equal(3);
    expect(errorStub.calledOnce).to.equal(true);
    expect(errorStub.firstCall.args[0]).to.include('Unexpected crash in worker');
  });
});
