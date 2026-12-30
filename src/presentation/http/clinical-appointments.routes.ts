import { NextFunction, Request, Response, Router } from 'express';
import { z } from 'zod';
import { ScheduleAppointmentUseCase } from '../../application';
import { ConflictError, NotFoundError, ValidationError } from '../../core/errors';
import { getValidatedData } from '../../core/middlewares';
import { IdParamDto, IdParamSchema } from '../../core/validation';
import { DomainConflictError, DomainNotFoundError, DomainValidationError } from '../../domain';
import {
  InMemoryClinicalAppointmentRepository,
  WebSocketRealtimeNotifierAdapter,
} from '../../infrastructure';
import { authenticateJWT } from '../../middlewares/auth.middleware';
import { authorizeRight } from '../../middlewares/rbac.middleware';
import { validateSchema } from '../../middlewares/validate-schema.middleware';

export const ScheduleAppointmentSchema = z
  .object({
    patientId: z.string().trim().min(4, 'patientId es obligatorio'),
    doctorName: z.string().trim().min(3, 'doctorName debe tener al menos 3 caracteres').max(120),
    specialty: z.string().trim().min(3, 'specialty debe tener al menos 3 caracteres').max(80),
    triageLevel: z.enum(['EMERGENCY', 'URGENT', 'STANDARD']),
    scheduledAt: z.string().datetime({ message: 'scheduledAt debe ser una fecha ISO 8601 válida' }),
    durationMinutes: z.number().int().min(15).max(240),
  })
  .strict();

export type ScheduleAppointmentBodyDto = z.infer<typeof ScheduleAppointmentSchema>;

function mapDomainError(error: unknown): unknown {
  if (error instanceof DomainConflictError) {
    return new ConflictError(error.message);
  }
  if (error instanceof DomainNotFoundError) {
    return new NotFoundError(error.message);
  }
  if (error instanceof DomainValidationError) {
    return new ValidationError(error.message, [
      { field: 'domain', code: error.code, message: error.message },
    ]);
  }
  return error;
}

export interface ClinicalAppointmentsPresentationModule {
  readonly router: Router;
  reset(): void;
}

export function createClinicalAppointmentsPresentationModule(): ClinicalAppointmentsPresentationModule {
  const repository = new InMemoryClinicalAppointmentRepository();
  const notifier = new WebSocketRealtimeNotifierAdapter();
  const useCase = new ScheduleAppointmentUseCase(repository, notifier);

  const router = Router();

  router.post(
    '/',
    authenticateJWT,
    authorizeRight('appointments:create'),
    validateSchema(ScheduleAppointmentSchema, 'body'),
    async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const dto = getValidatedData(res).body as ScheduleAppointmentBodyDto;
        const created = await useCase.schedule(dto);
        res.status(201).json(created);
      } catch (error) {
        next(mapDomainError(error));
      }
    },
  );

  router.get(
    '/',
    authenticateJWT,
    authorizeRight('appointments:read'),
    async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const items = await useCase.list();
        res.status(200).json({ data: items, total: items.length });
      } catch (error) {
        next(mapDomainError(error));
      }
    },
  );

  router.patch(
    '/:id/cancel',
    authenticateJWT,
    authorizeRight('appointments:update'),
    validateSchema(IdParamSchema, 'params'),
    async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
      try {
        const { id } = getValidatedData(res).params as IdParamDto;
        const cancelled = await useCase.cancel(id);
        res.status(200).json(cancelled);
      } catch (error) {
        next(mapDomainError(error));
      }
    },
  );

  return {
    router,
    reset: (): void => repository.clear(),
  };
}
