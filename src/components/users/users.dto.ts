import { z } from 'zod';

export interface User {
  id: string;
  fullname: string | null;
  username: string;
  email: string;
  passwordHash: string;
  roleId: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PublicUser = Omit<User, 'passwordHash'>;

export const CreateUserDtoSchema = z
  .object({
    fullname: z
      .string({ invalid_type_error: 'fullname must be a string' })
      .trim()
      .min(2, 'fullname must be at least 2 characters long')
      .max(50, 'fullname must not exceed 50 characters')
      .nullable()
      .optional(),
    username: z
      .string({
        required_error: 'username is required',
        invalid_type_error: 'username must be a string',
      })
      .trim()
      .min(3, 'username must be at least 3 characters long')
      .max(30, 'username must not exceed 30 characters')
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        'username may only contain letters, numbers, dots, underscores, and hyphens',
      ),
    email: z
      .string({
        required_error: 'email is required',
        invalid_type_error: 'email must be a string',
      })
      .trim()
      .toLowerCase()
      .email('email must be a valid email address')
      .max(60, 'email must not exceed 60 characters'),
    password: z
      .string({
        required_error: 'password is required',
        invalid_type_error: 'password must be a string',
      })
      .min(8, 'password must be at least 8 characters long')
      .max(128, 'password must not exceed 128 characters'),
    roleId: z
      .string({ invalid_type_error: 'roleId must be a string' })
      .trim()
      .min(1, 'roleId must not be empty')
      .max(64, 'roleId must not exceed 64 characters')
      .default('MEMBER'),
  })
  .strict();

export const UpdateUserDtoSchema = z
  .object({
    fullname: z
      .string({ invalid_type_error: 'fullname must be a string' })
      .trim()
      .min(2, 'fullname must be at least 2 characters long')
      .max(50, 'fullname must not exceed 50 characters')
      .nullable()
      .optional(),
    username: z
      .string({
        required_error: 'username is required',
        invalid_type_error: 'username must be a string',
      })
      .trim()
      .min(3, 'username must be at least 3 characters long')
      .max(30, 'username must not exceed 30 characters')
      .regex(
        /^[a-zA-Z0-9._-]+$/,
        'username may only contain letters, numbers, dots, underscores, and hyphens',
      ),
    email: z
      .string({
        required_error: 'email is required',
        invalid_type_error: 'email must be a string',
      })
      .trim()
      .toLowerCase()
      .email('email must be a valid email address')
      .max(60, 'email must not exceed 60 characters'),
    password: z
      .string({ invalid_type_error: 'password must be a string' })
      .min(8, 'password must be at least 8 characters long')
      .max(128, 'password must not exceed 128 characters')
      .optional(),
    roleId: z
      .string({
        required_error: 'roleId is required',
        invalid_type_error: 'roleId must be a string',
      })
      .trim()
      .min(1, 'roleId must not be empty')
      .max(64, 'roleId must not exceed 64 characters'),
  })
  .strict();

export type CreateUserDto = z.infer<typeof CreateUserDtoSchema>;
export type UpdateUserDto = z.infer<typeof UpdateUserDtoSchema>;
