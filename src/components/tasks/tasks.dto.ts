import { z } from 'zod';
import { isoDateStringSchema } from '../../core/validation';

export enum TaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
}

export enum TaskStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
}

export interface TaskRecord {
  id: string;
  projectId: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  userId: string | null;
  estimatedStartTime: string | null;
  estimatedEndTime: string | null;
  actualStartTime: string | null;
  actualEndTime: string | null;
  supportedFiles: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectTaskListResponse {
  data: TaskRecord[];
  meta: {
    projectId: string;
    totalItems: number;
    statusFilter: TaskStatus | null;
  };
}

const TaskFieldsShape = {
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
};

function validateEstimatedTimeRange(
  data: { estimatedStartTime?: string | null; estimatedEndTime?: string | null },
  ctx: z.RefinementCtx,
): void {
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
}

export const CreateProjectTaskDtoSchema = z
  .object(TaskFieldsShape)
  .strict()
  .superRefine(validateEstimatedTimeRange);

export const CreateTaskDtoSchema = z
  .object({
    projectId: z
      .string({
        required_error: 'projectId is required',
        invalid_type_error: 'projectId must be a string',
      })
      .trim()
      .min(1, 'projectId must not be empty'),
    ...TaskFieldsShape,
  })
  .strict()
  .superRefine(validateEstimatedTimeRange);

export const UpdateTaskDtoSchema = z
  .object({
    ...TaskFieldsShape,
    status: z.nativeEnum(TaskStatus, {
      errorMap: () => ({
        message: 'status must be one of: TODO, IN_PROGRESS, COMPLETED',
      }),
    }),
  })
  .strict()
  .superRefine(validateEstimatedTimeRange);

export const UpdateTaskStatusDtoSchema = z
  .object({
    status: z.nativeEnum(TaskStatus, {
      errorMap: () => ({
        message: 'status must be one of: TODO, IN_PROGRESS, COMPLETED',
      }),
    }),
  })
  .strict();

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

export const ListTasksQuerySchema = z
  .object({
    page: z.coerce
      .number({ invalid_type_error: 'page must be a valid integer' })
      .int('page must be an integer')
      .min(1, 'page must be at least 1')
      .default(1),
    limit: z.coerce
      .number({ invalid_type_error: 'limit must be a valid integer' })
      .int('limit must be an integer')
      .min(1, 'limit must be at least 1')
      .max(100, 'limit must not exceed 100')
      .default(10),
    projectId: z.string().trim().min(1, 'projectId must not be empty').optional(),
    status: z
      .nativeEnum(TaskStatus, {
        errorMap: () => ({
          message: 'status must be one of: TODO, IN_PROGRESS, COMPLETED',
        }),
      })
      .optional(),
    priority: z
      .nativeEnum(TaskPriority, {
        errorMap: () => ({
          message: 'priority must be one of: LOW, MEDIUM, HIGH',
        }),
      })
      .optional(),
  })
  .strict();

export type CreateProjectTaskDto = z.infer<typeof CreateProjectTaskDtoSchema>;
export type CreateTaskDto = z.infer<typeof CreateTaskDtoSchema>;
export type UpdateTaskDto = z.infer<typeof UpdateTaskDtoSchema>;
export type UpdateTaskStatusDto = z.infer<typeof UpdateTaskStatusDtoSchema>;
export type TaskFilterQueryDto = z.infer<typeof TaskFilterQuerySchema>;
export type ListTasksQueryDto = z.infer<typeof ListTasksQuerySchema>;
