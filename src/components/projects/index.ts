import { Router } from 'express';
import { ProjectsController } from './projects.controller';
import { ProjectRecord, ProjectWithTasks } from './projects.dto';
import { Project } from './projects.entity';
import { ProjectsRepository } from './projects.repository';
import { createProjectsRouter } from './projects.routes';
import { ProjectsService, ProjectTasksProvider } from './projects.service';

export { Project };
export type { ProjectRecord, ProjectTasksProvider, ProjectWithTasks };

export interface ProjectsModuleDependencies {
  findTasksByProjectId: ProjectTasksProvider;
}

export interface ProjectsModule {
  readonly router: Router;
  isActiveProject(id: string): boolean;
  reset(): void;
}

export function createProjectsModule(deps: ProjectsModuleDependencies): ProjectsModule {
  const repository = new ProjectsRepository();
  const service = new ProjectsService(repository, deps.findTasksByProjectId);
  const controller = new ProjectsController(service);
  const router = createProjectsRouter(controller);

  return {
    router,
    isActiveProject: (id: string): boolean => service.isActiveProject(id),
    reset: (): void => repository.clear(),
  };
}
