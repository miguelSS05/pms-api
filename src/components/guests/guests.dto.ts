import { z } from 'zod';
import { HateoasLinks } from '../../core/hateoas';
import { PaginationMeta } from '../../core/validation';

export interface GuestRecord {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  documentId: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GuestResource extends GuestRecord {
  _links: HateoasLinks;
}

export interface PaginatedGuestsResource {
  data: GuestResource[];
  meta: PaginationMeta;
  _links: HateoasLinks;
}

const GuestBaseSchema = z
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
      .email('email debe tener un formato válido')
      .max(150, 'email no debe exceder 150 caracteres'),
    phone: z
      .string({ invalid_type_error: 'phone debe ser una cadena' })
      .trim()
      .min(7, 'phone debe tener al menos 7 dígitos')
      .max(30, 'phone no debe exceder 30 caracteres')
      .nullable()
      .optional(),
    documentId: z
      .string({
        required_error: 'documentId es obligatorio',
        invalid_type_error: 'documentId debe ser una cadena',
      })
      .trim()
      .min(4, 'documentId debe tener al menos 4 caracteres')
      .max(50, 'documentId no debe exceder 50 caracteres'),
  })
  .strict();

export const CreateGuestSchema = GuestBaseSchema;
export const UpdateGuestSchema = GuestBaseSchema;

export type CreateGuestDto = z.infer<typeof CreateGuestSchema>;
export type UpdateGuestDto = z.infer<typeof UpdateGuestSchema>;
