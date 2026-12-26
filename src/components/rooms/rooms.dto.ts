import { z } from 'zod';

export enum RoomStatus {
  AVAILABLE = 'AVAILABLE',
  OCCUPIED = 'OCCUPIED',
  CLEANING = 'CLEANING',
  MAINTENANCE = 'MAINTENANCE',
  OUT_OF_SERVICE = 'OUT_OF_SERVICE',
}

export enum RoomType {
  STANDARD = 'STANDARD',
  DELUXE = 'DELUXE',
  SUITE = 'SUITE',
  CONFERENCE = 'CONFERENCE',
}

export interface RoomRecord {
  id: string;
  number: string;
  type: RoomType;
  floor: number;
  capacity: number;
  ratePerNight: number;
  status: RoomStatus;
  updatedBy: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export const CreateRoomDtoSchema = z
  .object({
    number: z
      .string({
        required_error: 'number is required',
        invalid_type_error: 'number must be a string',
      })
      .trim()
      .min(1, 'number must not be empty')
      .max(20, 'number must not exceed 20 characters'),
    type: z.nativeEnum(RoomType, {
      errorMap: () => ({
        message: 'type must be one of: STANDARD, DELUXE, SUITE, CONFERENCE',
      }),
    }),
    floor: z
      .number({
        required_error: 'floor is required',
        invalid_type_error: 'floor must be an integer',
      })
      .int('floor must be an integer')
      .min(0, 'floor must be at least 0')
      .max(200, 'floor must not exceed 200'),
    capacity: z
      .number({
        required_error: 'capacity is required',
        invalid_type_error: 'capacity must be an integer',
      })
      .int('capacity must be an integer')
      .min(1, 'capacity must be at least 1')
      .max(500, 'capacity must not exceed 500'),
    ratePerNight: z
      .number({
        required_error: 'ratePerNight is required',
        invalid_type_error: 'ratePerNight must be a number',
      })
      .finite('ratePerNight must be a finite number')
      .gt(0, 'ratePerNight must be greater than 0'),
  })
  .strict();

export const UpdateRoomStatusDtoSchema = z
  .object({
    status: z.nativeEnum(RoomStatus, {
      errorMap: () => ({
        message:
          'status must be one of: AVAILABLE, OCCUPIED, CLEANING, MAINTENANCE, OUT_OF_SERVICE',
      }),
    }),
  })
  .strict();

export type CreateRoomDto = z.infer<typeof CreateRoomDtoSchema>;
export type UpdateRoomStatusDto = z.infer<typeof UpdateRoomStatusDtoSchema>;
