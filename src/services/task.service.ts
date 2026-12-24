import { randomUUID } from 'node:crypto';
import {
  CreateTaskDto,
  TaskFilterQueryDto,
  UpdateTaskStatusDto,
} from '../dtos/task.dto';
import { Task, TaskStatus } from '../entities/task.entity';
import { NotFoundError } from '../errors/app.error';
import { InMemoryStore } from '../repositories/in-memory.store';

export interface TaskListResponse {
  data: Task[];
  meta: {
    projectId: string;
    totalItems: number;
    statusFilter: TaskStatus | null;
  };
}

export class TaskService {
  constructor(private readonly store: InMemoryStore) {}

  public createTask(projectId: string, dto: CreateTaskDto): Task {
    this.ensureActiveProjectExists(projectId);

    const now = new Date().toISOString();
    const task: Task = {
      id: randomUUID(),
      projectId,
      title: dto.title,
      description: dto.description,
      priority: dto.priority,
      status: TaskStatus.TODO,
      userId: dto.userId ?? null,
      estimatedStartTime: dto.estimatedStartTime ?? null,
      estimatedEndTime: dto.estimatedEndTime ?? null,
      actualStartTime: null,
      actualEndTime: null,
      supportedFiles: dto.supportedFiles ?? null,
      createdAt: now,
      updatedAt: now,
    };

    return this.store.saveTask(task);
  }

  public listTasksByProject(
    projectId: string,
    filter: TaskFilterQueryDto,
  ): TaskListResponse {
    this.ensureActiveProjectExists(projectId);

    const tasks = this.store.findTasksByProjectId(projectId, filter.status);
    return {
      data: tasks,
      meta: {
        projectId,
        totalItems: tasks.length,
        statusFilter: filter.status ?? null,
      },
    };
  }

  public updateTaskStatus(taskId: string, dto: UpdateTaskStatusDto): Task {
    const existing = this.store.findTaskById(taskId);
    if (!existing) {
      throw new NotFoundError(`Task with id '${taskId}' was not found.`);
    }

    const parentProject = this.store.findProjectById(existing.projectId);
    if (!parentProject || !parentProject.isActive) {
      throw new NotFoundError(`Task with id '${taskId}' was not found.`);
    }

    const now = new Date().toISOString();
    let actualStartTime = existing.actualStartTime;
    let actualEndTime = existing.actualEndTime;

    if (dto.status === TaskStatus.IN_PROGRESS) {
      if (actualStartTime === null) {
        actualStartTime = now;
      }
      actualEndTime = null;
    } else if (dto.status === TaskStatus.COMPLETED) {
      if (actualStartTime === null) {
        actualStartTime = now;
      }
      actualEndTime = now;
    } else {
      actualEndTime = null;
    }

    const updated: Task = {
      ...existing,
      status: dto.status,
      actualStartTime,
      actualEndTime,
      updatedAt: now,
    };

    return this.store.saveTask(updated);
  }

  private ensureActiveProjectExists(projectId: string): void {
    const project = this.store.findProjectById(projectId);
    if (!project || !project.isActive) {
      throw new NotFoundError(`Project with id '${projectId}' was not found.`);
    }
  }
}
