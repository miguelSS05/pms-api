import { z } from 'zod';

/** Estado de una reserva dentro del ciclo operativo del PMS. */
export enum ReservationStatus {
  CONFIRMED = 'CONFIRMED',
  CHECKED_IN = 'CHECKED_IN',
  CHECKED_OUT = 'CHECKED_OUT',
  CANCELLED = 'CANCELLED',
}

export interface ReservationRecord {
  id: string;
  hotelId: string;
  roomId: string;
  guestName: string;
  guestEmail: string;
  guestsCount: number;
  checkInDate: string;
  checkOutDate: string;
  status: ReservationStatus;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Esquema estricto para creación de reservas (OWASP API3:2023).
 * Valida UUIDs de hotel y habitación, formato de fechas ISO, rechaza campos
 * no autorizados (.strict()) y garantiza que checkOutDate > checkInDate (.refine()).
 */
export const CreateReservationSchema = z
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

export type CreateReservationDto = z.infer<typeof CreateReservationSchema>;
