import { randomUUID } from 'node:crypto';
import { NotFoundError } from '../../core/errors';
import {
  buildPaginatedResponse,
  PaginatedResponse,
  PaginationQueryDto,
} from '../../core/validation';
import type { TaskRecord } from '../tasks';
import {
  CreateProjectDto,
  ProjectRecord,
  ProjectWithTasks,
  UpdateProjectDto,
} from './projects.dto';
import { ProjectsRepository } from './projects.repository';

export type ProjectTasksProvider = (projectId: string) => TaskRecord[];

export class ProjectsService {
  constructor(
    private readonly repository: ProjectsRepository,
    private readonly findTasksByProjectId: ProjectTasksProvider,
  ) {}

  public createProject(dto: CreateProjectDto): ProjectRecord {
    const now = new Date().toISOString();
    const project: ProjectRecord = {
      id: randomUUID(),
      title: dto.title,
      description: dto.description ?? null,
      budget: dto.budget,
      startDate: dto.startDate ?? null,
      dueDate: dto.dueDate,
      userIds: dto.userIds ? [...dto.userIds] : [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    return this.repository.save(project);
  }

  public listProjects(query: PaginationQueryDto): PaginatedResponse<ProjectRecord> {
    const activeProjects = this.repository.findAllActive();
    return buildPaginatedResponse(activeProjects, query.page, query.limit);
  }

  public getProjectById(id: string): ProjectWithTasks {
    const project = this.findActiveProjectOrThrow(id);
    const tasks = this.findTasksByProjectId(project.id);

    return {
      ...project,
      tasks,
    };
  }

  public updateProject(id: string, dto: UpdateProjectDto): ProjectRecord {
    const existing = this.findActiveProjectOrThrow(id);
    const updated: ProjectRecord = {
      ...existing,
      title: dto.title,
      description: dto.description ?? null,
      budget: dto.budget,
      startDate: dto.startDate ?? null,
      dueDate: dto.dueDate,
      userIds: dto.userIds ? [...dto.userIds] : [],
      updatedAt: new Date().toISOString(),
    };

    return this.repository.save(updated);
  }

  public softDeleteProject(id: string): ProjectRecord {
    const existing = this.findActiveProjectOrThrow(id);
    const deleted: ProjectRecord = {
      ...existing,
      isActive: false,
      updatedAt: new Date().toISOString(),
    };

    return this.repository.save(deleted);
  }

  public isActiveProject(id: string): boolean {
    const project = this.repository.findById(id);
    return Boolean(project && project.isActive);
  }

  private findActiveProjectOrThrow(id: string): ProjectRecord {
    const project = this.repository.findById(id);
    if (!project || !project.isActive) {
      throw new NotFoundError(`Project with id '${id}' was not found.`);
    }
    return project;
  }
}
