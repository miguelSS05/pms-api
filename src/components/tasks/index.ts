import { Router } from 'express';
import { TasksController } from './tasks.controller';
import { ProjectTaskListResponse, Task, TaskPriority, TaskStatus } from './tasks.dto';
import { TasksRepository } from './tasks.repository';
import { createProjectTasksRouter, createTasksRouter } from './tasks.routes';
import { ProjectActiveChecker, TasksService } from './tasks.service';

export { TaskPriority, TaskStatus };
export type { ProjectActiveChecker, ProjectTaskListResponse, Task };

export interface TasksModuleDependencies {
  isActiveProject: ProjectActiveChecker;
}

export interface TasksModule {
  readonly router: Router;
  readonly projectTasksRouter: Router;
  findActiveTasksByProjectId(projectId: string): Task[];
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
    findActiveTasksByProjectId: (projectId: string): Task[] =>
      service.findActiveTasksByProjectId(projectId),
    reset: (): void => repository.clear(),
  };
}
