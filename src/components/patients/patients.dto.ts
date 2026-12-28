import { z } from 'zod';
import { HateoasLinks } from '../../core/hateoas';
import { PaginationMeta } from '../../core/validation';

export interface PatientRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  documentId: string;
  phone: string | null;
  medicalRecordNumber: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PatientResource extends PatientRecord {
  cacheHit?: boolean;
  persistenceEngine?: 'postgres' | 'in-memory';
  _links: HateoasLinks;
}

export interface PaginatedPatientsResource {
  data: PatientResource[];
  meta: PaginationMeta;
  persistence: {
    database: 'postgres' | 'in-memory';
    cacheKey: string;
    cachedLatestPatientId: string | null;
  };
  _links: HateoasLinks;
}

export const CreatePatientSchema = z
  .object({
    firstName: z
      .string({
        required_error: 'firstName es obligatorio',
        invalid_type_error: 'firstName debe ser una cadena',
      })
      .trim()
      .min(2, 'firstName debe tener al menos 2 caracteres')
      .max(100, 'firstName no debe exceder 100 caracteres'),
    lastName: z
      .string({
        required_error: 'lastName es obligatorio',
        invalid_type_error: 'lastName debe ser una cadena',
      })
      .trim()
      .min(2, 'lastName debe tener al menos 2 caracteres')
      .max(100, 'lastName no debe exceder 100 caracteres'),
    email: z
      .string({
        required_error: 'email es obligatorio',
        invalid_type_error: 'email debe ser una cadena',
      })
      .trim()
      .toLowerCase()
      .email('email debe ser un correo electrónico válido')
      .max(150, 'email no debe exceder 150 caracteres'),
    documentId: z
      .string({
        required_error: 'documentId es obligatorio',
        invalid_type_error: 'documentId debe ser una cadena',
      })
      .trim()
      .min(4, 'documentId debe tener al menos 4 caracteres')
      .max(60, 'documentId no debe exceder 60 caracteres'),
    phone: z
      .string({ invalid_type_error: 'phone debe ser una cadena' })
      .trim()
      .min(7, 'phone debe tener al menos 7 caracteres')
      .max(40, 'phone no debe exceder 40 caracteres')
      .nullable()
      .optional(),
    medicalRecordNumber: z
      .string({
        required_error: 'medicalRecordNumber es obligatorio',
        invalid_type_error: 'medicalRecordNumber debe ser una cadena',
      })
      .trim()
      .min(4, 'medicalRecordNumber debe tener al menos 4 caracteres')
      .max(60, 'medicalRecordNumber no debe exceder 60 caracteres'),
  })
  .strict();

export type CreatePatientDto = z.infer<typeof CreatePatientSchema>;
