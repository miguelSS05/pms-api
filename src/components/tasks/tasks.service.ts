import { randomUUID } from 'node:crypto';
import { NotFoundError } from '../../core/errors';
import { buildPaginatedResponse, PaginatedResponse } from '../../core/validation';
import {
  CreateProjectTaskDto,
  CreateTaskDto,
  ListTasksQueryDto,
  ProjectTaskListResponse,
  TaskFilterQueryDto,
  TaskRecord,
  TaskStatus,
  UpdateTaskDto,
  UpdateTaskStatusDto,
} from './tasks.dto';
import { TasksRepository } from './tasks.repository';

export type ProjectActiveChecker = (projectId: string) => boolean;

export class TasksService {
  constructor(
    private readonly repository: TasksRepository,
    private readonly isActiveProject: ProjectActiveChecker,
  ) {}

  public createTask(dto: CreateTaskDto): TaskRecord {
    const { projectId, ...taskFields } = dto;
    return this.createTaskForProject(projectId, taskFields);
  }

  public createTaskForProject(projectId: string, dto: CreateProjectTaskDto): TaskRecord {
    this.ensureActiveProjectExists(projectId);

    const now = new Date().toISOString();
    const task: TaskRecord = {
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
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    return this.repository.save(task);
  }

  public listTasks(query: ListTasksQueryDto): PaginatedResponse<TaskRecord> {
    if (query.projectId !== undefined) {
      this.ensureActiveProjectExists(query.projectId);
    }

    const matching = this.repository
      .findAllActive({
        projectId: query.projectId,
        status: query.status,
        priority: query.priority,
      })
      .filter((task) => this.isActiveProject(task.projectId));

    return buildPaginatedResponse(matching, query.page, query.limit);
  }

  public listTasksByProject(
    projectId: string,
    filter: TaskFilterQueryDto,
  ): ProjectTaskListResponse {
    this.ensureActiveProjectExists(projectId);

    const tasks = this.repository.findAllActive({
      projectId,
      status: filter.status,
    });

    return {
      data: tasks,
      meta: {
        projectId,
        totalItems: tasks.length,
        statusFilter: filter.status ?? null,
      },
    };
  }

  public getTaskById(taskId: string): TaskRecord {
    return this.findActiveTaskOrThrow(taskId);
  }

  public updateTask(taskId: string, dto: UpdateTaskDto): TaskRecord {
    const existing = this.findActiveTaskOrThrow(taskId);
    const now = new Date().toISOString();
    const { actualStartTime, actualEndTime } = this.computeActualTimestamps(
      existing,
      dto.status,
      now,
    );

    const updated: TaskRecord = {
      ...existing,
      title: dto.title,
      description: dto.description,
      priority: dto.priority,
      status: dto.status,
      userId: dto.userId ?? null,
      estimatedStartTime: dto.estimatedStartTime ?? null,
      estimatedEndTime: dto.estimatedEndTime ?? null,
      actualStartTime,
      actualEndTime,
      supportedFiles: dto.supportedFiles ?? null,
      updatedAt: now,
    };

    return this.repository.save(updated);
  }

  public updateTaskStatus(taskId: string, dto: UpdateTaskStatusDto): TaskRecord {
    const existing = this.findActiveTaskOrThrow(taskId);
    const now = new Date().toISOString();
    const { actualStartTime, actualEndTime } = this.computeActualTimestamps(
      existing,
      dto.status,
      now,
    );

    const updated: TaskRecord = {
      ...existing,
      status: dto.status,
      actualStartTime,
      actualEndTime,
      updatedAt: now,
    };

    return this.repository.save(updated);
  }

  public softDeleteTask(taskId: string): TaskRecord {
    const existing = this.findActiveTaskOrThrow(taskId);
    const deleted: TaskRecord = {
      ...existing,
      isActive: false,
      updatedAt: new Date().toISOString(),
    };

    return this.repository.save(deleted);
  }

  public findActiveTasksByProjectId(projectId: string): TaskRecord[] {
    return this.repository.findAllActive({ projectId });
  }

  private findActiveTaskOrThrow(taskId: string): TaskRecord {
    const existing = this.repository.findById(taskId);
    if (!existing || !existing.isActive || !this.isActiveProject(existing.projectId)) {
      throw new NotFoundError(`Task with id '${taskId}' was not found.`);
    }
    return existing;
  }

  private ensureActiveProjectExists(projectId: string): void {
    if (!this.isActiveProject(projectId)) {
      throw new NotFoundError(`Project with id '${projectId}' was not found.`);
    }
  }

  private computeActualTimestamps(
    existing: TaskRecord,
    nextStatus: TaskStatus,
    now: string,
  ): { actualStartTime: string | null; actualEndTime: string | null } {
    let actualStartTime = existing.actualStartTime;
    let actualEndTime = existing.actualEndTime;

    if (nextStatus === TaskStatus.IN_PROGRESS) {
      if (actualStartTime === null) {
        actualStartTime = now;
      }
      actualEndTime = null;
    } else if (nextStatus === TaskStatus.COMPLETED) {
      if (actualStartTime === null) {
        actualStartTime = now;
      }
      actualEndTime = now;
    } else {
      actualEndTime = null;
    }

    return { actualStartTime, actualEndTime };
  }
}
