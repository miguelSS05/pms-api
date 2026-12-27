import { z } from 'zod';
import { HateoasLinks } from '../../core/hateoas';
import { PaginationMeta } from '../../core/validation';

/** Estados de la máquina de estados de reservas (Bookings). */
export enum BookingStatus {
  CONFIRMED = 'CONFIRMED',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

export enum PaymentMethod {
  CARD = 'CARD',
  TRANSFER = 'TRANSFER',
  CASH = 'CASH',
}

export interface BookingRecord {
  id: string;
  hotelId: string;
  roomId: string;
  guestId: string | null;
  guestName: string;
  guestEmail: string;
  guestsCount: number;
  checkInDate: string;
  checkOutDate: string;
  totalAmount: number;
  status: BookingStatus;
  paymentReference: string | null;
  paidAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookingResource extends BookingRecord {
  _links: HateoasLinks;
}

export interface PaginatedBookingsResource {
  data: BookingResource[];
  meta: PaginationMeta;
  _links: HateoasLinks;
}

export const CreateBookingSchema = z
  .object({
    hotelId: z
      .string({
        required_error: 'hotelId es obligatorio',
        invalid_type_error: 'hotelId debe ser un UUID válido',
      })
      .uuid('hotelId debe tener formato UUID válido'),
    roomId: z
      .string({
        required_error: 'roomId es obligatorio',
        invalid_type_error: 'roomId debe ser un UUID válido',
      })
      .uuid('roomId debe tener formato UUID válido'),
    guestId: z
      .string({ invalid_type_error: 'guestId debe ser un UUID válido' })
      .uuid('guestId debe tener formato UUID válido')
      .nullable()
      .optional(),
    guestName: z
      .string({
        required_error: 'guestName es obligatorio',
        invalid_type_error: 'guestName debe ser una cadena',
      })
      .trim()
      .min(2, 'guestName debe tener al menos 2 caracteres')
      .max(120, 'guestName no debe exceder 120 caracteres'),
    guestEmail: z
      .string({
        required_error: 'guestEmail es obligatorio',
        invalid_type_error: 'guestEmail debe ser una cadena',
      })
      .trim()
      .toLowerCase()
      .email('guestEmail debe ser un correo electrónico válido'),
    guestsCount: z
      .number({
        required_error: 'guestsCount es obligatorio',
        invalid_type_error: 'guestsCount debe ser un entero',
      })
      .int('guestsCount debe ser un número entero')
      .min(1, 'guestsCount debe ser al menos 1')
      .max(20, 'guestsCount no debe exceder 20'),
    totalAmount: z
      .number({
        required_error: 'totalAmount es obligatorio',
        invalid_type_error: 'totalAmount debe ser un número',
      })
      .finite('totalAmount debe ser un número finito')
      .positive('totalAmount debe ser estrictamente positivo (> 0)'),
    checkInDate: z.coerce.date({
      errorMap: () => ({
        message: 'checkInDate debe ser una fecha ISO 8601 válida',
      }),
    }),
    checkOutDate: z.coerce.date({
      errorMap: () => ({
        message: 'checkOutDate debe ser una fecha ISO 8601 válida',
      }),
    }),
  })
  .strict()
  .refine((data) => data.checkOutDate > data.checkInDate, {
    message: 'La fecha de salida debe ser estrictamente posterior a la fecha de entrada',
    path: ['checkOutDate'],
  });

export const ProcessPaymentSchema = z
  .object({
    method: z.nativeEnum(PaymentMethod, {
      errorMap: () => ({
        message: 'method debe ser uno de: CARD, TRANSFER, CASH',
      }),
    }),
    reference: z
      .string({
        required_error: 'reference es obligatorio',
        invalid_type_error: 'reference debe ser una cadena',
      })
      .trim()
      .min(4, 'reference debe tener al menos 4 caracteres')
      .max(80, 'reference no debe exceder 80 caracteres'),
  })
  .strict();

export type CreateBookingDto = z.infer<typeof CreateBookingSchema>;
export type ProcessPaymentDto = z.infer<typeof ProcessPaymentSchema>;
