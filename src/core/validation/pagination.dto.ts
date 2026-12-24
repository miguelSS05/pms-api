import { z } from 'zod';

export const PaginationQuerySchema = z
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
  })
  .strict();

export type PaginationQueryDto = z.infer<typeof PaginationQuerySchema>;

export const IdParamSchema = z
  .object({
    id: z.string().trim().min(1, 'id path parameter is required'),
  })
  .strict();

export type IdParamDto = z.infer<typeof IdParamSchema>;

export interface PaginationMeta {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export function buildPaginatedResponse<T>(
  allItems: T[],
  page: number,
  limit: number,
): PaginatedResponse<T> {
  const totalItems = allItems.length;
  const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / limit);
  const offset = (page - 1) * limit;
  const data = allItems.slice(offset, offset + limit);

  return {
    data,
    meta: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1 && totalPages > 0,
    },
  };
}
