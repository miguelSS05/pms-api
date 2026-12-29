import { expect } from 'chai';
import express from 'express';
import sinon from 'sinon';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { HealthController } from '../../src/components/health';
import { loadConfig } from '../../src/core/config';
import { DatabaseConnection } from '../../src/core/database';
import { RedisCommandClient } from '../../src/middlewares/rate-limit.middleware';

function makeTestDatabase(): DatabaseConnection {
  const cfg = loadConfig().database;
  return new DatabaseConnection({
    ...cfg,
    engine: 'in-memory',
    name: 'pms_health_unit_test',
    closeDelayMs: 0,
  });
}

describe('Unit | HealthController (Liveness & Readiness Probes - GET /api/v1/health)', () => {
  afterEach(() => {
    sinon.restore();
  });

  it('retorna HTTP 200 OK con liveness (Event Loop lag) y readiness (PostgreSQL SELECT 1 + Redis PING)', async () => {
    const database = makeTestDatabase();
    await database.connect();

    const fakeDataSource = {
      isInitialized: true,
      query: sinon.stub().resolves([{ '?column?': 1 }]),
    } as unknown as DataSource;
    sinon.stub(database, 'getDataSource').returns(fakeDataSource);

    const fakeRedis: RedisCommandClient = {
      call: sinon.stub().resolves('PONG'),
      quit: sinon.stub().resolves('OK'),
    };

    const app = express();
    const controller = new HealthController({
      database,
      redisClient: fakeRedis,
      isShuttingDown: () => false,
    });
    app.get('/api/v1/health', controller.check);

    const res = await request(app).get('/api/v1/health');
    await database.close();

    expect(res.status).to.equal(200);
    expect(res.body.status).to.equal('ok');
    expect(res.body.service).to.equal('pms-backend');
    expect(res.body.responseTimeMs).to.be.a('number').and.at.least(0);
    expect(res.body.liveness.status).to.equal('alive');
    expect(res.body.liveness.eventLoopLagMs).to.be.a('number').and.at.least(0);
    expect(res.body.readiness.status).to.equal('ready');
    expect(res.body.readiness.postgres.status).to.equal('up');
    expect(res.body.readiness.postgres.detail).to.equal('SELECT 1 OK');
    expect(res.body.readiness.redis.status).to.equal('up');
    expect(res.body.readiness.redis.detail).to.equal('PING -> PONG');
  });

  it('retorna HTTP 503 Service Unavailable identificando postgres cuando SELECT 1 falla', async () => {
    const database = makeTestDatabase();
    await database.connect();

    const failingDataSource = {
      isInitialized: true,
      query: sinon.stub().rejects(new Error('connection terminated unexpectedly')),
    } as unknown as DataSource;
    sinon.stub(database, 'getDataSource').returns(failingDataSource);

    const fakeRedis: RedisCommandClient = {
      call: sinon.stub().resolves('PONG'),
      quit: sinon.stub().resolves('OK'),
    };

    const app = express();
    const controller = new HealthController({
      database,
      redisClient: fakeRedis,
      isShuttingDown: () => false,
    });
    app.get('/api/v1/health', controller.check);

    const res = await request(app).get('/api/v1/health');
    await database.close();

    expect(res.status).to.equal(503);
    expect(res.body.status).to.equal('unhealthy');
    expect(res.body.failedSubsystems).to.deep.equal(['postgres']);
    expect(res.body.readiness.postgres.status).to.equal('down');
    expect(res.body.readiness.postgres.detail).to.include('connection terminated');
    expect(res.body.readiness.redis.status).to.equal('up');
  });

  it('retorna HTTP 503 Service Unavailable identificando redis cuando PING falla', async () => {
    const database = makeTestDatabase();
    await database.connect();

    const failingRedis: RedisCommandClient = {
      call: sinon.stub().rejects(new Error('ECONNREFUSED 127.0.0.1:6379')),
      quit: sinon.stub().resolves('OK'),
    };

    const app = express();
    const controller = new HealthController({
      database,
      redisClient: failingRedis,
      isShuttingDown: () => false,
    });
    app.get('/api/v1/health', controller.check);

    const res = await request(app).get('/api/v1/health');
    await database.close();

    expect(res.status).to.equal(503);
    expect(res.body.status).to.equal('unhealthy');
    expect(res.body.failedSubsystems).to.deep.equal(['redis']);
    expect(res.body.readiness.postgres.status).to.equal('up');
    expect(res.body.readiness.redis.status).to.equal('down');
    expect(res.body.readiness.redis.detail).to.include('ECONNREFUSED');
  });

  it('retorna HTTP 503 cuando la instancia está en apagado seguro (shutting_down) o BD desconectada', async () => {
    const database = makeTestDatabase();
    // Sin llamar database.connect() -> postgres down + shutting_down

    const app = express();
    const controller = new HealthController({
      database,
      redisClient: null,
      isShuttingDown: () => true,
    });
    app.get('/api/v1/health', controller.check);

    const res = await request(app).get('/api/v1/health');

    expect(res.status).to.equal(503);
    expect(res.body.status).to.equal('shutting_down');
    expect(res.body.failedSubsystems).to.include('process-shutdown');
    expect(res.body.failedSubsystems).to.include('postgres');
    expect(res.body.readiness.redis.status).to.equal('disabled');
  });
});
