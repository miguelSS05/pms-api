import { Router } from 'express';
import { createProjectsModule, ProjectsModule } from './components/projects';
import { createRoomsModule, RoomsModule } from './components/rooms';
import { createTasksModule, TaskRecord, TasksModule } from './components/tasks';
import { createUsersModule, UsersModule } from './components/users';

export interface ApiV1RouterBundle {
  readonly router: Router;
  resetAllStores(): void;
}

export function createApiV1Router(): ApiV1RouterBundle {
  let tasksModuleRef: TasksModule | undefined;

  const projectsModule: ProjectsModule = createProjectsModule({
    findTasksByProjectId: (projectId: string): TaskRecord[] =>
      tasksModuleRef ? tasksModuleRef.findActiveTasksByProjectId(projectId) : [],
  });

  const tasksModule: TasksModule = createTasksModule({
    isActiveProject: (projectId: string): boolean => projectsModule.isActiveProject(projectId),
  });
  tasksModuleRef = tasksModule;

  const usersModule: UsersModule = createUsersModule();
  const roomsModule: RoomsModule = createRoomsModule();

  const router = Router();

  // Strict versioned mounting under /api/v1
  const mountedRoutes: Array<{ name: string; mountPath: string; subRouter: Router }> = [
    { name: 'UsersModule', mountPath: '/users', subRouter: usersModule.router },
    { name: 'RoomsModule', mountPath: '/rooms', subRouter: roomsModule.router },
    { name: 'ProjectsModule', mountPath: '/projects', subRouter: projectsModule.router },
    {
      name: 'TasksModule (Nested)',
      mountPath: '/projects',
      subRouter: tasksModule.projectTasksRouter,
    },
    { name: 'TasksModule', mountPath: '/tasks', subRouter: tasksModule.router },
  ];

  for (const route of mountedRoutes) {
    router.use(route.mountPath, route.subRouter);
    console.log(`[Router] ${route.name} -> /api/v1${route.mountPath} - Loaded`);
  }

  return {
    router,
    resetAllStores: (): void => {
      usersModule.reset();
      roomsModule.reset();
      projectsModule.reset();
      tasksModule.reset();
    },
  };
}
