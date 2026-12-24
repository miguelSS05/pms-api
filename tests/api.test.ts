import assert from 'node:assert/strict';
import { AddressInfo } from 'node:net';
import { Server } from 'node:http';
import { after, before, beforeEach, describe, it } from 'node:test';
import { createApp } from '../src/app';
import { Project, ProjectWithTasks } from '../src/entities/project.entity';
import { Task, TaskPriority, TaskStatus } from '../src/entities/task.entity';
import { PaginatedResponse } from '../src/dtos/pagination.dto';
import { ProblemDetails } from '../src/errors/rfc7807';
import { InMemoryStore } from '../src/repositories/in-memory.store';
import { ProjectService } from '../src/services/project.service';
import { TaskListResponse, TaskService } from '../src/services/task.service';

interface JsonFetchResult<T> {
  status: number;
  contentType: string;
  body: T;
}

describe('PMS API v1.0.0 - Integration & Unit Tests', () => {
  const store = new InMemoryStore();
  let server: Server;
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
    const body = (await response.json()) as T;
    return { status: response.status, contentType, body };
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
    const app = createApp({ store });
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const address = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err?: Error) => {
        if (err) {
          reject(err);
          return;
        }
        resolve();
      });
    });
  });

  beforeEach(() => {
    store.clear();
  });

  describe('Pure Services (Express-agnostic)', () => {
    it('should execute ProjectService and TaskService without Express', () => {
      const isolatedStore = new InMemoryStore();
      const projectService = new ProjectService(isolatedStore);
      const taskService = new TaskService(isolatedStore);

      const project = projectService.createProject({
        title: 'Pure Service Project',
        budget: 15000,
        dueDate: '2026-12-31',
      });
      assert.equal(project.isActive, true);

      const task = taskService.createTask(project.id, {
        title: 'Design Architecture',
        description: 'Define layered services',
        priority: TaskPriority.HIGH,
      });
      assert.equal(task.status, TaskStatus.TODO);

      const updated = taskService.updateTaskStatus(task.id, {
        status: TaskStatus.COMPLETED,
      });
      assert.equal(updated.status, TaskStatus.COMPLETED);
      assert.ok(updated.actualStartTime !== null);
      assert.ok(updated.actualEndTime !== null);
    });
  });

  describe('POST /api/v1/projects', () => {
    it('creates a valid project and returns 201 Created', async () => {
      const res = await requestJson<Project>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Migration Platform',
          description: 'Cloud migration project',
          budget: 50000,
          startDate: '2026-01-10',
          dueDate: '2026-08-20',
          userIds: ['user-1', 'user-2'],
        }),
      });

      assert.equal(res.status, 201);
      assert.ok(res.body.id.length > 0);
      assert.equal(res.body.title, 'Migration Platform');
      assert.equal(res.body.budget, 50000);
      assert.equal(res.body.isActive, true);
      assert.deepEqual(res.body.userIds, ['user-1', 'user-2']);
    });

    it('rejects short title, non-positive budget, and invalid dueDate with RFC 7807', async () => {
      const res = await requestJson<ProblemDetails>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Abc',
          budget: 0,
          dueDate: '2026-02-30',
        }),
      });

      assertRfc7807(res, 400, '/api/v1/projects');
      assert.ok(Array.isArray(res.body.errors));
      const fields = res.body.errors.map((e) => e.field);
      assert.ok(fields.includes('title'));
      assert.ok(fields.includes('budget'));
      assert.ok(fields.includes('dueDate'));
    });

    it('blocks Mass Assignment via Zod .strict() (OWASP API3:2023)', async () => {
      const res = await requestJson<ProblemDetails>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Secure Project',
          budget: 1000,
          dueDate: '2026-12-01',
          isActive: false,
          adminOverride: true,
        }),
      });

      assertRfc7807(res, 400, '/api/v1/projects');
      assert.ok(Array.isArray(res.body.errors));
      const unrecognized = res.body.errors.filter((e) => e.code === 'unrecognized_key');
      assert.equal(unrecognized.length, 2);
    });
  });

  describe('GET /api/v1/projects (Pagination)', () => {
    it('lists active projects with pagination metadata', async () => {
      for (let i = 1; i <= 5; i += 1) {
        await requestJson<Project>('/api/v1/projects', {
          method: 'POST',
          body: JSON.stringify({
            title: `Project Number ${i}`,
            budget: 1000 * i,
            dueDate: '2026-12-31',
          }),
        });
      }

      const page1 = await requestJson<PaginatedResponse<Project>>(
        '/api/v1/projects?page=1&limit=2',
      );
      assert.equal(page1.status, 200);
      assert.equal(page1.body.data.length, 2);
      assert.equal(page1.body.meta.page, 1);
      assert.equal(page1.body.meta.limit, 2);
      assert.equal(page1.body.meta.totalItems, 5);
      assert.equal(page1.body.meta.totalPages, 3);
      assert.equal(page1.body.meta.hasNextPage, true);
      assert.equal(page1.body.meta.hasPreviousPage, false);

      const page3 = await requestJson<PaginatedResponse<Project>>(
        '/api/v1/projects?page=3&limit=2',
      );
      assert.equal(page3.status, 200);
      assert.equal(page3.body.data.length, 1);
      assert.equal(page3.body.meta.hasNextPage, false);
      assert.equal(page3.body.meta.hasPreviousPage, true);
    });

    it('rejects unrecognized query parameters via .strict()', async () => {
      const res = await requestJson<ProblemDetails>(
        '/api/v1/projects?page=1&limit=10&hack=true',
      );
      assertRfc7807(res, 400, '/api/v1/projects');
    });
  });

  describe('GET / PUT / DELETE /api/v1/projects/:id', () => {
    it('returns project detail with associated tasks and 404 when not found', async () => {
      const notFound = await requestJson<ProblemDetails>('/api/v1/projects/non-existent-id');
      assertRfc7807(notFound, 404, '/api/v1/projects/non-existent-id');

      const created = await requestJson<Project>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Project With Tasks',
          budget: 8000,
          dueDate: '2026-11-30',
        }),
      });

      await requestJson<Task>(`/api/v1/projects/${created.body.id}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: 'Initial Setup',
          description: 'Bootstrap project repository',
          priority: TaskPriority.HIGH,
        }),
      });

      const detail = await requestJson<ProjectWithTasks>(
        `/api/v1/projects/${created.body.id}`,
      );
      assert.equal(detail.status, 200);
      assert.equal(detail.body.id, created.body.id);
      assert.equal(detail.body.tasks.length, 1);
      assert.equal(detail.body.tasks[0]?.title, 'Initial Setup');
    });

    it('performs full update via PUT and rejects extra fields', async () => {
      const created = await requestJson<Project>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Original Title',
          description: 'Old description',
          budget: 5000,
          dueDate: '2026-10-10',
        }),
      });

      const updated = await requestJson<Project>(`/api/v1/projects/${created.body.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          title: 'Updated Project Title',
          description: 'New description',
          budget: 12000,
          dueDate: '2026-12-20',
          userIds: ['user-99'],
        }),
      });

      assert.equal(updated.status, 200);
      assert.equal(updated.body.title, 'Updated Project Title');
      assert.equal(updated.body.budget, 12000);
      assert.deepEqual(updated.body.userIds, ['user-99']);
      assert.equal(updated.body.isActive, true);

      const massAssignAttempt = await requestJson<ProblemDetails>(
        `/api/v1/projects/${created.body.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            title: 'Updated Project Title',
            budget: 12000,
            dueDate: '2026-12-20',
            isActive: false,
          }),
        },
      );
      assertRfc7807(massAssignAttempt, 400, `/api/v1/projects/${created.body.id}`);
    });

    it('performs soft delete marking isActive: false and hides from active queries', async () => {
      const created = await requestJson<Project>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Soft Delete Target',
          budget: 3000,
          dueDate: '2026-09-15',
        }),
      });

      const deleted = await requestJson<Project>(`/api/v1/projects/${created.body.id}`, {
        method: 'DELETE',
      });
      assert.equal(deleted.status, 200);
      assert.equal(deleted.body.isActive, false);

      const afterDeleteGet = await requestJson<ProblemDetails>(
        `/api/v1/projects/${created.body.id}`,
      );
      assertRfc7807(afterDeleteGet, 404, `/api/v1/projects/${created.body.id}`);

      const list = await requestJson<PaginatedResponse<Project>>('/api/v1/projects');
      assert.equal(list.body.meta.totalItems, 0);
    });
  });

  describe('Tasks Endpoints (/api/v1/projects/:id/tasks & /api/v1/tasks/:id/status)', () => {
    it('creates tasks, filters by status, and atomically updates status', async () => {
      const projectRes = await requestJson<Project>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Task Workflow Project',
          budget: 20000,
          dueDate: '2026-12-31',
        }),
      });
      const projectId = projectRes.body.id;

      const t1 = await requestJson<Task>(`/api/v1/projects/${projectId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: 'Task One',
          description: 'First task description',
          priority: TaskPriority.LOW,
        }),
      });
      assert.equal(t1.status, 201);
      assert.equal(t1.body.status, TaskStatus.TODO);

      const t2 = await requestJson<Task>(`/api/v1/projects/${projectId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: 'Task Two',
          description: 'Second task description',
          priority: TaskPriority.HIGH,
        }),
      });
      assert.equal(t2.status, 201);

      const patched = await requestJson<Task>(`/api/v1/tasks/${t2.body.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: TaskStatus.IN_PROGRESS }),
      });
      assert.equal(patched.status, 200);
      assert.equal(patched.body.status, TaskStatus.IN_PROGRESS);
      assert.ok(patched.body.actualStartTime !== null);

      const allTasks = await requestJson<TaskListResponse>(
        `/api/v1/projects/${projectId}/tasks`,
      );
      assert.equal(allTasks.status, 200);
      assert.equal(allTasks.body.data.length, 2);

      const inProgressTasks = await requestJson<TaskListResponse>(
        `/api/v1/projects/${projectId}/tasks?status=IN_PROGRESS`,
      );
      assert.equal(inProgressTasks.status, 200);
      assert.equal(inProgressTasks.body.data.length, 1);
      assert.equal(inProgressTasks.body.data[0]?.id, t2.body.id);

      const completed = await requestJson<Task>(`/api/v1/tasks/${t2.body.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: TaskStatus.COMPLETED }),
      });
      assert.equal(completed.status, 200);
      assert.equal(completed.body.status, TaskStatus.COMPLETED);
      assert.ok(completed.body.actualEndTime !== null);
    });

    it('validates task priority and blocks Mass Assignment on PATCH status', async () => {
      const projectRes = await requestJson<Project>('/api/v1/projects', {
        method: 'POST',
        body: JSON.stringify({
          title: 'Task Validation Project',
          budget: 10000,
          dueDate: '2026-12-31',
        }),
      });

      const invalidTask = await requestJson<ProblemDetails>(
        `/api/v1/projects/${projectRes.body.id}/tasks`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'Bad Task',
            description: 'Invalid priority test',
            priority: 'CRITICAL',
          }),
        },
      );
      assertRfc7807(invalidTask, 400, `/api/v1/projects/${projectRes.body.id}/tasks`);

      const createdTask = await requestJson<Task>(
        `/api/v1/projects/${projectRes.body.id}/tasks`,
        {
          method: 'POST',
          body: JSON.stringify({
            title: 'Valid Task',
            description: 'Valid task description',
            priority: TaskPriority.MEDIUM,
          }),
        },
      );

      const patchMassAssign = await requestJson<ProblemDetails>(
        `/api/v1/tasks/${createdTask.body.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({
            status: TaskStatus.IN_PROGRESS,
            priority: TaskPriority.HIGH,
          }),
        },
      );
      assertRfc7807(patchMassAssign, 400, `/api/v1/tasks/${createdTask.body.id}/status`);
    });
  });

  describe('RFC 7807 Edge Cases & Swagger UI', () => {
    it('returns RFC 7807 for malformed JSON and unknown routes', async () => {
      const rawRes = await fetch(`${baseUrl}/api/v1/projects`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{ invalid json',
      });
      const malformed: JsonFetchResult<ProblemDetails> = {
        status: rawRes.status,
        contentType: rawRes.headers.get('content-type') ?? '',
        body: (await rawRes.json()) as ProblemDetails,
      };
      assertRfc7807(malformed, 400, '/api/v1/projects');

      const unknown = await requestJson<ProblemDetails>('/api/v1/does-not-exist');
      assertRfc7807(unknown, 404, '/api/v1/does-not-exist');
    });

    it('serves Swagger UI at /api-docs and OpenAPI JSON at /api-docs.json', async () => {
      const uiRes = await fetch(`${baseUrl}/api-docs/`);
      assert.equal(uiRes.status, 200);
      const html = await uiRes.text();
      assert.match(html, /Swagger UI/i);

      const specRes = await requestJson<{
        openapi: string;
        paths: Record<string, Record<string, unknown>>;
      }>('/api-docs.json');
      assert.equal(specRes.status, 200);
      assert.equal(specRes.body.openapi, '3.0.3');

      const paths = specRes.body.paths;
      assert.ok(paths['/api/v1/projects']?.['post']);
      assert.ok(paths['/api/v1/projects']?.['get']);
      assert.ok(paths['/api/v1/projects/{id}']?.['get']);
      assert.ok(paths['/api/v1/projects/{id}']?.['put']);
      assert.ok(paths['/api/v1/projects/{id}']?.['delete']);
      assert.ok(paths['/api/v1/projects/{id}/tasks']?.['post']);
      assert.ok(paths['/api/v1/projects/{id}/tasks']?.['get']);
      assert.ok(paths['/api/v1/tasks/{id}/status']?.['patch']);
    });
  });
});
