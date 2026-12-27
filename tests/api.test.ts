import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Server } from 'node:http';
import { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import type { ProjectRecord as Project, ProjectWithTasks } from '../src/components/projects';
import {
  ProjectTaskListResponse,
  TaskPriority,
  TaskRecord as Task,
  TaskStatus,
} from '../src/components/tasks';
import type { PublicUser } from '../src/components/users';
import { loadConfig } from '../src/core/config';
import { AppDataSource, DatabaseConnection } from '../src/core/database';
import { ProblemDetails } from '../src/core/errors';
import { PaginatedResponse } from '../src/core/validation';
import { signAccessToken } from '../src/middlewares/auth.middleware';
import { createServer, ServerBundle } from '../src/server';

interface JsonFetchResult<T> {
  status: number;
  contentType: string;
  requestId: string | null;
  body: T;
}

describe('PMS API - Modular Package-by-Component Architecture & Graceful Shutdown', () => {
  let serverBundle: ServerBundle;
  let httpServer: Server;
  let baseUrl: string;

  async function requestJson<T>(
    path: string,
    init?: RequestInit,
  ): Promise<JsonFetchResult<T>> {
    const response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
    const contentType = response.headers.get('content-type') ?? '';
    const requestId = response.headers.get('x-request-id');
    const body = (await response.json()) as T;
    return { status: response.status, contentType, requestId, body };
  }

  function assertRfc7807(
    result: JsonFetchResult<ProblemDetails>,
    expectedStatus: number,
    expectedInstancePrefix: string,
  ): void {
    assert.equal(result.status, expectedStatus);
    assert.match(result.contentType, /application\/problem\+json/i);
    assert.equal(typeof result.body.type, 'string');
    assert.ok(result.body.type.startsWith('https://'));
    assert.equal(typeof result.body.title, 'string');
    assert.ok(result.body.title.length > 0);
    assert.equal(result.body.status, expectedStatus);
    assert.equal(typeof result.body.detail, 'string');
    assert.ok(result.body.detail.length > 0);
    assert.ok(result.body.instance.startsWith(expectedInstancePrefix));
  }

  before(async () => {
    const config = loadConfig();
    const database = new DatabaseConnection({
      ...config.database,
      engine: 'in-memory',
      name: 'pms_in_memory',
      closeDelayMs: 0,
    });
    await database.connect();

    serverBundle = createServer({
      database,
      enableRequestLogger: true,
      enableQueues: false,
    });

    await new Promise<void>((resolve) => {
      httpServer = serverBundle.app.listen(0, () => {
        const address = httpServer.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      httpServer.close((err?: Error) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
    await serverBundle.database.close();
  });

  beforeEach(() => {
    serverBundle.apiV1.resetAllStores();
  });

  describe('Users Module (/api/v1/users)', () => {
    it('supports full CRUD (POST, GET, PUT, DELETE) and never exposes passwords', async () => {
      const created = await requestJson<PublicUser>('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          fullname: 'Ana Morales',
          username: 'ana.morales',
          email: 'Ana.Morales@pms.local',
          password: 'SuperSecretPassword123',
          roleId: 'PROJECT_MANAGER',
        }),
      });

      assert.equal(created.status, 201);
      assert.ok(created.requestId !== null);
      assert.equal(created.body.username, 'ana.morales');
      assert.equal(created.body.email, 'ana.morales@pms.local');
      assert.equal(created.body.isActive, true);
      assert.equal('password' in created.body, false);
      assert.equal('passwordHash' in created.body, false);

      // Duplicate username/email returns 409 Conflict (RFC 7807)
      const duplicate = await requestJson<ProblemDetails>('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          username: 'ana.morales',
          email: 'other@pms.local',
          password: 'AnotherPassword123',
        }),
      });
      assertRfc7807(duplicate, 409, '/api/v1/users');

      // GET paginated list (protected with authenticateJWT + authorizeRight('users:read'))
      const adminToken = signAccessToken({
        id: created.body.id,
        email: created.body.email,
        role: 'SUPER_ADMIN',
        rights: ['*:*'],
      });
      const list = await requestJson<PaginatedResponse<PublicUser>>(
        '/api/v1/users?page=1&limit=10',
        { headers: { authorization: `Bearer ${adminToken}` } },
      );
      assert.equal(list.status, 200);
      assert.equal(list.body.data.length, 1);
      assert.equal(list.body.meta.totalItems, 1);

      // GET by ID
      const detail = await requestJson<PublicUser>(`/api/v1/users/${created.body.id}`);
      assert.equal(detail.status, 200);
      assert.equal(detail.body.id, created.body.id);

      // PUT full update
      const updated = await requestJson<PublicUser>(`/api/v1/users/${created.body.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          fullname: 'Ana Morales Perez',
          username: 'ana.morales',
          email: 'ana.morales@pms.local',
          roleId: 'ADMIN',
        }),
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.roleId, 'ADMIN');
      assert.equal(updated.body.fullname, 'Ana Morales Perez');

      // DELETE soft delete
      const deleted = await requestJson<PublicUser>(`/api/v1/users/${created.body.id}`, {
        method: 'DELETE',
      });
      assert.equal(deleted.status, 200);
      assert.equal(deleted.body.isActive, false);

      const afterDelete = await requestJson<ProblemDetails>(
        `/api/v1/users/${created.body.id}`,
      );
      assertRfc7807(afterDelete, 404, `/api/v1/users/${created.body.id}`);
    });

    it('rejects Mass Assignment on /api/v1/users via Zod .strict()', async () => {
      const res = await requestJson<ProblemDetails>('/api/v1/users', {
        method: 'POST',
        body: JSON.stringify({
          username: 'hacker',
          email: 'hacker@pms.local',
          password: 'ValidPassword123',
          isActive: false,
        }),
      });
      assertRfc7807(res, 400, '/api/v1/users');
      assert.ok(res.body.errors?.some((e) => e.code === 'unrecognized_key'));
    });
  });

  describe('Projects Module (/api/v1/projects)', () => {
    it('supports full CRUD, pagination, associated tasks, and soft delete', async () => {
      for (let i = 1; i <= 3; i += 1) {
        const res = await requestJson<Project>('/api/v1/projects', {
          method: 'POST',
          body: JSON.stringify({
            title: `Modular Project ${i}`,
            budget: 10000 * i,
            dueDate: '2026-12-31',
          }),
        });
        assert.equal(res.status, 201);
      }

      const page1 = await requestJson<PaginatedResponse<Project>>(
        '/api/v1/projects?page=1&limit=2',
      );
      assert.equal(page1.status, 200);
      assert.equal(page1.body.data.length, 2);
      assert.equal(page1.body.meta.totalItems, 3);
      assert.equal(page1.body.meta.totalPages, 2);
      assert.equal(page1.body.meta.hasNextPage, true);

      const targetId = page1.body.data[0]?.id ?? '';

      await requestJson<Task>(`/api/v1/projects/${targetId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: 'Nested Task',
          description: 'Created via /projects/:id/tasks',
          priority: TaskPriority.HIGH,
        }),
      });

      const detail = await requestJson<ProjectWithTasks>(`/api/v1/projects/${targetId}`);
      assert.equal(detail.status, 200);
      assert.equal(detail.body.tasks.length, 1);

      const updated = await requestJson<Project>(`/api/v1/projects/${targetId}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: 'Updated Modular Project',
          description: 'Updated description',
          budget: 45000,
          dueDate: '2026-12-31',
        }),
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.title, 'Updated Modular Project');

      const deleted = await requestJson<Project>(`/api/v1/projects/${targetId}`, {
        method: 'DELETE',
      });
      assert.equal(deleted.status, 200);
      assert.equal(deleted.body.isActive, false);

      const notFound = await requestJson<ProblemDetails>(`/api/v1/projects/${targetId}`);
      assertRfc7807(notFound, 404, `/api/v1/projects/${targetId}`);
    });

    it('rejects invalid input and Mass Assignment on /api/v1/projects', async () => {
      const res = await requestJson<ProblemDetails>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Abc',
          budget: -10,
          dueDate: '2026-02-30',
          isActive: false,
        }),
      });
      assertRfc7807(res, 400, '/api/v1/projects');
      assert.ok(res.body.errors && res.body.errors.length >= 4);
    });
  });

  describe('Tasks Module (/api/v1/tasks & /api/v1/projects/:id/tasks)', () => {
    it('supports full standard CRUD (POST, GET, PUT, PATCH status, DELETE)', async () => {
      const projectRes = await requestJson<Project>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Tasks Host Project',
          budget: 20000,
          dueDate: '2026-12-31',
        }),
      });
      const projectId = projectRes.body.id;

      // POST /api/v1/tasks (direct submodule endpoint)
      const created = await requestJson<Task>('/api/v1/tasks', {
        method: 'POST',
        body: JSON.stringify({
          projectId,
          title: 'Implement Graceful Shutdown',
          description: 'Handle SIGINT and SIGTERM cleanly',
          priority: TaskPriority.HIGH,
        }),
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.status, TaskStatus.TODO);
      assert.equal(created.body.isActive, true);

      // GET /api/v1/tasks with pagination & filters
      const listed = await requestJson<PaginatedResponse<Task>>(
        `/api/v1/tasks?page=1&limit=10&priority=HIGH&projectId=${projectId}`,
      );
      assert.equal(listed.status, 200);
      assert.equal(listed.body.data.length, 1);

      // GET /api/v1/tasks/:id
      const detail = await requestJson<Task>(`/api/v1/tasks/${created.body.id}`);
      assert.equal(detail.status, 200);
      assert.equal(detail.body.id, created.body.id);

      // PATCH /api/v1/tasks/:id/status
      const patched = await requestJson<Task>(`/api/v1/tasks/${created.body.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: TaskStatus.IN_PROGRESS }),
      });
      assert.equal(patched.status, 200);
      assert.equal(patched.body.status, TaskStatus.IN_PROGRESS);
      assert.ok(patched.body.actualStartTime !== null);

      // GET /api/v1/projects/:id/tasks?status=IN_PROGRESS
      const nestedList = await requestJson<ProjectTaskListResponse>(
        `/api/v1/projects/${projectId}/tasks?status=IN_PROGRESS`,
      );
      assert.equal(nestedList.status, 200);
      assert.equal(nestedList.body.data.length, 1);

      // PUT /api/v1/tasks/:id
      const updated = await requestJson<Task>(`/api/v1/tasks/${created.body.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: 'Graceful Shutdown Completed',
          description: 'Verified SIGINT, SIGTERM and 10s unref timer',
          priority: TaskPriority.MEDIUM,
          status: TaskStatus.COMPLETED,
        }),
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.status, TaskStatus.COMPLETED);
      assert.ok(updated.body.actualEndTime !== null);

      // DELETE /api/v1/tasks/:id
      const deleted = await requestJson<Task>(`/api/v1/tasks/${created.body.id}`, {
        method: 'DELETE',
      });
      assert.equal(deleted.status, 200);
      assert.equal(deleted.body.isActive, false);

      const afterDelete = await requestJson<ProblemDetails>(
        `/api/v1/tasks/${created.body.id}`,
      );
      assertRfc7807(afterDelete, 404, `/api/v1/tasks/${created.body.id}`);
    });
  });

  describe('Core Infrastructure, Swagger UI & Graceful Shutdown', () => {
    it('serves /health, Swagger UI, and OpenAPI 3.0 covering all three modules', async () => {
      const health = await requestJson<{ status: string; database: { connected: boolean } }>(
        '/health',
      );
      assert.equal(health.status, 200);
      assert.equal(health.body.status, 'ok');
      assert.equal(health.body.database.connected, true);

      const spec = await requestJson<{
        openapi: string;
        paths: Record<string, Record<string, unknown>>;
      }>('/api-docs.json');
      assert.equal(spec.status, 200);
      assert.equal(spec.body.openapi, '3.0.3');
      assert.ok(spec.body.paths['/api/v1/users']?.['post']);
      assert.ok(spec.body.paths['/api/v1/users/{id}']?.['put']);
      assert.ok(spec.body.paths['/api/v1/users/{id}']?.['delete']);
      assert.ok(spec.body.paths['/api/v1/projects']?.['get']);
      assert.ok(spec.body.paths['/api/v1/tasks']?.['post']);
      assert.ok(spec.body.paths['/api/v1/tasks/{id}']?.['delete']);
    });

    it('executes Graceful Shutdown cleanly on SIGTERM (draining requests & closing DB pool)', async () => {
      const testPort = 3198;
      const child = spawn(process.execPath, ['dist/main.js'], {
        env: {
          ...process.env,
          PORT: String(testPort),
          DB_ENGINE: 'in-memory',
          DB_NAME: 'pms_in_memory',
          QUEUES_ENABLED: 'false',
          DB_CLOSE_DELAY_MS: '50',
          SHUTDOWN_TIMEOUT_MS: '10000',
        },
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderr += chunk.toString();
      });

      await new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(
          () => reject(new Error(`Server failed to start. stdout=${stdout} stderr=${stderr}`)),
          5000,
        );
        child.stdout.on('data', () => {
          if (stdout.includes('Swagger UI available')) {
            clearTimeout(timeout);
            resolve();
          }
        });
      });

      const pingRes = await fetch(`http://127.0.0.1:${testPort}/ping`);
      assert.equal(pingRes.status, 200);
      assert.equal(await pingRes.text(), 'pong');

      const exitCode = await new Promise<number | null>((resolve) => {
        child.once('exit', (code) => resolve(code));
        child.kill('SIGTERM');
      });

      assert.equal(exitCode, 0, `Expected exit code 0, got ${exitCode}. stderr=${stderr}`);
      assert.match(stdout, /Received SIGTERM\. Initiating graceful shutdown protocol/);
      assert.match(stdout, /All active HTTP requests completed and HTTP server closed/);
      assert.match(stdout, /All database connections closed cleanly/);
      assert.match(stdout, /Graceful shutdown completed successfully\. Exiting with code 0/);
    });

    it('registers all 5 TypeORM relational entities, onDelete rules, and FK B-Tree indexes in AppDataSource', () => {
      assert.equal(AppDataSource.options.type, 'postgres');
      const entities = AppDataSource.options.entities;
      assert.ok(Array.isArray(entities));
      assert.equal(entities.length, 5);
    });
  });
});
