import { Router } from 'express';
import { TasksController } from './tasks.controller';
import { ProjectTaskListResponse, TaskPriority, TaskRecord, TaskStatus } from './tasks.dto';
import { Task, TaskEntityPriority, TaskEntityStatus } from './tasks.entity';
import { TasksRepository } from './tasks.repository';
import { createProjectTasksRouter, createTasksRouter } from './tasks.routes';
import { ProjectActiveChecker, TasksService } from './tasks.service';

export { Task, TaskEntityPriority, TaskEntityStatus, TaskPriority, TaskStatus };
export type { ProjectActiveChecker, ProjectTaskListResponse, TaskRecord };

export interface TasksModuleDependencies {
  isActiveProject: ProjectActiveChecker;
}

export interface TasksModule {
  readonly router: Router;
  readonly projectTasksRouter: Router;
  findActiveTasksByProjectId(projectId: string): TaskRecord[];
  reset(): void;
}

export function createTasksModule(deps: TasksModuleDependencies): TasksModule {
  const repository = new TasksRepository();
  const service = new TasksService(repository, deps.isActiveProject);
  const controller = new TasksController(service);
  const router = createTasksRouter(controller);
  const projectTasksRouter = createProjectTasksRouter(controller);

  return {
    router,
    projectTasksRouter,
    findActiveTasksByProjectId: (projectId: string): TaskRecord[] =>
      service.findActiveTasksByProjectId(projectId),
    reset: (): void => repository.clear(),
  };
}
