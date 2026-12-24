import { randomUUID } from 'node:crypto';
import { PaginatedResponse, PaginationQueryDto } from '../dtos/pagination.dto';
import { CreateProjectDto, UpdateProjectDto } from '../dtos/project.dto';
import { Project, ProjectWithTasks } from '../entities/project.entity';
import { NotFoundError } from '../errors/app.error';
import { InMemoryStore } from '../repositories/in-memory.store';

export class ProjectService {
  constructor(private readonly store: InMemoryStore) {}

  public createProject(dto: CreateProjectDto): Project {
    const now = new Date().toISOString();
    const project: Project = {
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

    return this.store.saveProject(project);
  }

  public listProjects(query: PaginationQueryDto): PaginatedResponse<Project> {
    const { page, limit } = query;
    const activeProjects = this.store.findAllActiveProjects();
    const totalItems = activeProjects.length;
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);
    const offset = (page - 1) * limit;
    const data = activeProjects.slice(offset, offset + limit);

    return {
      data,
      meta: {
        page,
        limit,
        totalItems,
        totalPages,
        hasNextPage: page < totalPages,
        hasPreviousPage: page > 1 && totalPages > 0,
      },
    };
  }

  public getProjectById(id: string): ProjectWithTasks {
    const project = this.findActiveProjectOrThrow(id);
    const tasks = this.store.findTasksByProjectId(project.id);

    return {
      ...project,
      tasks,
    };
  }

  public updateProject(id: string, dto: UpdateProjectDto): Project {
    const existing = this.findActiveProjectOrThrow(id);
    const updated: Project = {
      ...existing,
      title: dto.title,
      description: dto.description ?? null,
      budget: dto.budget,
      startDate: dto.startDate ?? null,
      dueDate: dto.dueDate,
      userIds: dto.userIds ? [...dto.userIds] : [],
      updatedAt: new Date().toISOString(),
    };

    return this.store.saveProject(updated);
  }

  public softDeleteProject(id: string): Project {
    const existing = this.findActiveProjectOrThrow(id);
    const deleted: Project = {
      ...existing,
      isActive: false,
      updatedAt: new Date().toISOString(),
    };

    return this.store.saveProject(deleted);
  }

  private findActiveProjectOrThrow(id: string): Project {
    const project = this.store.findProjectById(id);
    if (!project || !project.isActive) {
      throw new NotFoundError(`Project with id '${id}' was not found.`);
    }
    return project;
  }
}
