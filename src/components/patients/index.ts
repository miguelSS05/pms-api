import { Router } from 'express';
import { DatabaseConnection } from '../../core/database';
import { PatientsController } from './patients.controller';
import {
  CreatePatientDto,
  CreatePatientSchema,
  PaginatedPatientsResource,
  PatientRecord,
  PatientResource,
} from './patients.dto';
import { Patient } from './patients.entity';
import { PatientsRepository } from './patients.repository';
import { createPatientsRouter } from './patients.routes';
import {
  buildPatientCacheKey,
  buildPatientLinks,
  PATIENTS_CACHE_LATEST_KEY,
  PatientsCachePort,
  PatientsService,
} from './patients.service';

export {
  buildPatientCacheKey,
  buildPatientLinks,
  CreatePatientSchema,
  Patient,
  PATIENTS_CACHE_LATEST_KEY,
  PatientsController,
  PatientsRepository,
  PatientsService,
};
export type {
  CreatePatientDto,
  PaginatedPatientsResource,
  PatientRecord,
  PatientResource,
  PatientsCachePort,
};

export interface PatientsModuleOptions {
  database?: DatabaseConnection;
  cache?: PatientsCachePort;
}

export interface PatientsModule {
  readonly router: Router;
  readonly controller: PatientsController;
  readonly service: PatientsService;
  reset(): void;
}

export function createPatientsModule(
  options: PatientsModuleOptions = {},
): PatientsModule {
  const repository = new PatientsRepository(options.database);
  const service = new PatientsService(repository, options.cache);
  const controller = new PatientsController(service);
  const router = createPatientsRouter(controller);

  return {
    router,
    controller,
    service,
    reset: (): void => repository.clear(),
  };
}
