import { Router } from 'express';
import { AuthModule, createAuthModule } from './components/auth';
import { BookingsModule, createBookingsModule } from './components/bookings';
import { createGuestsModule, GuestsModule } from './components/guests';
import {
  createPatientsModule,
  PatientsCachePort,
  PatientsModule,
} from './components/patients';
import { createProjectsModule, ProjectsModule } from './components/projects';
import { createReservationsModule, ReservationsModule } from './components/reservations';
import { createRoomsModule, RoomsModule } from './components/rooms';
import { createTasksModule, TaskRecord, TasksModule } from './components/tasks';
import { createUsersModule, UsersModule } from './components/users';
import { DatabaseConnection } from './core/database';
import {
  ClinicalAppointmentsPresentationModule,
  createClinicalAppointmentsPresentationModule,
} from './presentation';
import {
  createLoginRateLimiter,
  RateLimiterOverrides,
} from './middlewares/rate-limit.middleware';
import { BookingEmailDispatcher } from './queues';

export interface ApiV1RouterOptions {
  database?: DatabaseConnection;
  patientsCache?: PatientsCachePort;
  loginRateLimit?: RateLimiterOverrides;
  bookingEmailDispatcher?: BookingEmailDispatcher;
}

export interface ApiV1RouterBundle {
  readonly router: Router;
  readonly authModule: AuthModule;
  readonly bookingsModule: BookingsModule;
  readonly patientsModule: PatientsModule;
  readonly roomsModule: RoomsModule;
  resetAllStores(): void;
}

export function createApiV1Router(options: ApiV1RouterOptions = {}): ApiV1RouterBundle {
  let tasksModuleRef: TasksModule | undefined;

  const projectsModule: ProjectsModule = createProjectsModule({
    findTasksByProjectId: (projectId: string): TaskRecord[] =>
      tasksModuleRef ? tasksModuleRef.findActiveTasksByProjectId(projectId) : [],
  });

  const tasksModule: TasksModule = createTasksModule({
    isActiveProject: (projectId: string): boolean => projectsModule.isActiveProject(projectId),
  });
  tasksModuleRef = tasksModule;

  const authModule: AuthModule = createAuthModule({
    loginRateLimiter: createLoginRateLimiter(options.loginRateLimit),
  });
  const usersModule: UsersModule = createUsersModule();
  const roomsModule: RoomsModule = createRoomsModule();
  const bookingsModule: BookingsModule = createBookingsModule({
    emailDispatcher: options.bookingEmailDispatcher,
  });
  const guestsModule: GuestsModule = createGuestsModule();
  const patientsModule: PatientsModule = createPatientsModule({
    database: options.database,
    cache: options.patientsCache,
  });
  const appointmentsModule: ClinicalAppointmentsPresentationModule =
    createClinicalAppointmentsPresentationModule();
  const reservationsModule: ReservationsModule = createReservationsModule();

  const router = Router();

  // Strict versioned mounting under /api/v1
  const mountedRoutes: Array<{ name: string; mountPath: string; subRouter: Router }> = [
    { name: 'AuthModule', mountPath: '/auth', subRouter: authModule.router },
    { name: 'UsersModule', mountPath: '/users', subRouter: usersModule.router },
    { name: 'RoomsModule', mountPath: '/rooms', subRouter: roomsModule.router },
    { name: 'BookingsModule', mountPath: '/bookings', subRouter: bookingsModule.router },
    { name: 'GuestsModule', mountPath: '/guests', subRouter: guestsModule.router },
    { name: 'PatientsModule', mountPath: '/patients', subRouter: patientsModule.router },
    {
      name: 'ClinicalAppointmentsModule (Clean Architecture)',
      mountPath: '/appointments',
      subRouter: appointmentsModule.router,
    },
    {
      name: 'ReservationsModule',
      mountPath: '/reservations',
      subRouter: reservationsModule.router,
    },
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
    authModule,
    bookingsModule,
    patientsModule,
    roomsModule,
    resetAllStores: (): void => {
      authModule.reset();
      usersModule.reset();
      roomsModule.reset();
      bookingsModule.reset();
      guestsModule.reset();
      patientsModule.reset();
      appointmentsModule.reset();
      reservationsModule.reset();
      projectsModule.reset();
      tasksModule.reset();
    },
  };
}
