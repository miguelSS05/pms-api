import { z } from 'zod';
import { HateoasLinks } from '../../core/hateoas';
import { PaginationMeta } from '../../core/validation';

/** Estados operativos permitidos para una habitación del PMS. */
export enum RoomStatus {
  AVAILABLE = 'AVAILABLE',
  OCCUPIED = 'OCCUPIED',
  MAINTENANCE = 'MAINTENANCE',
}

/** Categorías de habitación soportadas. */
export enum RoomType {
  STANDARD = 'STANDARD',
  DELUXE = 'DELUXE',
  SUITE = 'SUITE',
  CONFERENCE = 'CONFERENCE',
}

export interface RoomRecord {
  id: string;
  hotelId: string;
  number: string;
  type: RoomType;
  floor: number;
  capacity: number;
  pricePerNight: number;
  status: RoomStatus;
  updatedBy: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RoomResource extends RoomRecord {
  _links: HateoasLinks;
}

export interface RoomPricingV2 {
  currency: 'USD';
  baseAmount: number;
  taxRate: number;
  taxAmount: number;
  totalAmount: number;
}

export interface RoomV2Resource {
  id: string;
  hotelId: string;
  number: string;
  type: RoomType;
  floor: number;
  capacity: number;
  status: RoomStatus;
  pricing: RoomPricingV2;
  updatedBy: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  _links: HateoasLinks;
}

export interface PaginatedRoomsResource {
  data: RoomResource[];
  meta: PaginationMeta;
  _links: HateoasLinks;
}

export interface PaginatedRoomsV2Resource {
  data: RoomV2Resource[];
  meta: PaginationMeta;
  _links: HateoasLinks;
}

/**
 * Esquema estricto para creación de habitaciones (OWASP API3:2023).
 * Valida UUID de hotel, estado permitido, precio positivo y rechaza claves no declaradas.
 */
export const CreateRoomSchema = z
  .object({
    hotelId: z
      .string({
        required_error: 'hotelId es obligatorio',
        invalid_type_error: 'hotelId debe ser una cadena UUID',
      })
      .uuid('hotelId debe tener un formato UUID válido'),
    number: z
      .string({
        required_error: 'number es obligatorio',
        invalid_type_error: 'number debe ser una cadena',
      })
      .trim()
      .min(1, 'number no puede estar vacío')
      .max(20, 'number no debe exceder 20 caracteres'),
    type: z.nativeEnum(RoomType, {
      errorMap: () => ({
        message: 'type debe ser uno de: STANDARD, DELUXE, SUITE, CONFERENCE',
      }),
    }),
    floor: z
      .number({
        required_error: 'floor es obligatorio',
        invalid_type_error: 'floor debe ser un entero',
      })
      .int('floor debe ser un número entero')
      .min(0, 'floor debe ser mayor o igual a 0')
      .max(200, 'floor no debe exceder 200'),
    capacity: z
      .number({
        required_error: 'capacity es obligatorio',
        invalid_type_error: 'capacity debe ser un entero',
      })
      .int('capacity debe ser un número entero')
      .min(1, 'capacity debe ser al menos 1')
      .max(500, 'capacity no debe exceder 500'),
    pricePerNight: z
      .number({
        required_error: 'pricePerNight es obligatorio',
        invalid_type_error: 'pricePerNight debe ser un número',
      })
      .finite('pricePerNight debe ser un número finito')
      .positive('pricePerNight debe ser un precio estrictamente positivo (> 0)'),
    status: z
      .nativeEnum(RoomStatus, {
        errorMap: () => ({
          message: 'status debe ser uno de: AVAILABLE, OCCUPIED, MAINTENANCE',
        }),
      })
      .default(RoomStatus.AVAILABLE),
  })
  .strict();

/**
 * Esquema estricto para actualización atómica del estado de una habitación.
 */
export const UpdateRoomStatusSchema = z
  .object({
    status: z.nativeEnum(RoomStatus, {
      errorMap: () => ({
        message: 'status debe ser uno de: AVAILABLE, OCCUPIED, MAINTENANCE',
      }),
    }),
  })
  .strict();

export type CreateRoomDto = z.infer<typeof CreateRoomSchema>;
export type UpdateRoomStatusDto = z.infer<typeof UpdateRoomStatusSchema>;
