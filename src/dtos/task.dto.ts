import { z } from 'zod';
import { TaskPriority, TaskStatus } from '../entities/task.entity';
import { isoDateStringSchema } from './date.schema';

const CreateTaskBaseSchema = z
  .object({
    title: z
      .string({
        required_error: 'title is required',
        invalid_type_error: 'title must be a string',
      })
      .trim()
      .min(3, 'title must be at least 3 characters long')
      .max(100, 'title must not exceed 100 characters'),
    description: z
      .string({
        required_error: 'description is required',
        invalid_type_error: 'description must be a string',
      })
      .trim()
      .min(1, 'description must not be empty')
      .max(500, 'description must not exceed 500 characters'),
    priority: z.nativeEnum(TaskPriority, {
      errorMap: () => ({
        message: 'priority must be one of: LOW, MEDIUM, HIGH',
      }),
    }),
    userId: z
      .string({ invalid_type_error: 'userId must be a string' })
      .trim()
      .min(1, 'userId must not be empty')
      .nullable()
      .optional(),
    estimatedStartTime: isoDateStringSchema('estimatedStartTime').nullable().optional(),
    estimatedEndTime: isoDateStringSchema('estimatedEndTime').nullable().optional(),
    supportedFiles: z
      .string({ invalid_type_error: 'supportedFiles must be a string' })
      .trim()
      .max(500, 'supportedFiles must not exceed 500 characters')
      .nullable()
      .optional(),
  })
  .strict();

export const CreateTaskDtoSchema = CreateTaskBaseSchema.superRefine((data, ctx) => {
  if (
    data.estimatedStartTime &&
    data.estimatedEndTime &&
    new Date(data.estimatedEndTime).getTime() < new Date(data.estimatedStartTime).getTime()
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['estimatedEndTime'],
      message: 'estimatedEndTime must be greater than or equal to estimatedStartTime',
    });
  }
});

export type CreateTaskDto = z.infer<typeof CreateTaskDtoSchema>;

export const TaskFilterQuerySchema = z
  .object({
    status: z
      .nativeEnum(TaskStatus, {
        errorMap: () => ({
          message: 'status must be one of: TODO, IN_PROGRESS, COMPLETED',
        }),
      })
      .optional(),
  })
  .strict();

export type TaskFilterQueryDto = z.infer<typeof TaskFilterQuerySchema>;

export const UpdateTaskStatusDtoSchema = z
  .object({
    status: z.nativeEnum(TaskStatus, {
      errorMap: () => ({
        message: 'status must be one of: TODO, IN_PROGRESS, COMPLETED',
      }),
    }),
  })
  .strict();

export type UpdateTaskStatusDto = z.infer<typeof UpdateTaskStatusDtoSchema>;
