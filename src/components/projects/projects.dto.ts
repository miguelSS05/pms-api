import { z } from 'zod';
import { isoDateStringSchema } from '../../core/validation';
import type { TaskRecord } from '../tasks';

export interface ProjectRecord {
  id: string;
  title: string;
  description: string | null;
  budget: number;
  startDate: string | null;
  dueDate: string;
  userIds: string[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectWithTasks extends ProjectRecord {
  tasks: TaskRecord[];
}

const ProjectPayloadBaseSchema = z
  .object({
    title: z
      .string({
        required_error: 'title is required',
        invalid_type_error: 'title must be a string',
      })
      .trim()
      .min(5, 'title must be at least 5 characters long')
      .max(100, 'title must not exceed 100 characters'),
    description: z
      .string({ invalid_type_error: 'description must be a string' })
      .trim()
      .max(500, 'description must not exceed 500 characters')
      .nullable()
      .optional(),
    budget: z
      .number({
        required_error: 'budget is required',
        invalid_type_error: 'budget must be a number',
      })
      .finite('budget must be a finite number')
      .gt(0, 'budget must be greater than 0'),
    startDate: isoDateStringSchema('startDate').nullable().optional(),
    dueDate: isoDateStringSchema('dueDate'),
    userIds: z
      .array(
        z
          .string({ invalid_type_error: 'each userId must be a string' })
          .trim()
          .min(1, 'userId must not be empty'),
        { invalid_type_error: 'userIds must be an array of strings' },
      )
      .optional(),
  })
  .strict();

function validateProjectDateRange(
  data: z.infer<typeof ProjectPayloadBaseSchema>,
  ctx: z.RefinementCtx,
): void {
  if (
    data.startDate &&
    new Date(data.dueDate).getTime() < new Date(data.startDate).getTime()
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['dueDate'],
      message: 'dueDate must be greater than or equal to startDate',
    });
  }
}

export const CreateProjectDtoSchema = ProjectPayloadBaseSchema.superRefine(
  validateProjectDateRange,
);

export const UpdateProjectDtoSchema = ProjectPayloadBaseSchema.superRefine(
  validateProjectDateRange,
);

export type CreateProjectDto = z.infer<typeof CreateProjectDtoSchema>;
export type UpdateProjectDto = z.infer<typeof UpdateProjectDtoSchema>;
