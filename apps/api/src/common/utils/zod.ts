import type { ZodError, ZodType } from 'zod';
import { ApiException } from '../errors/api.exception';

export interface ApiErrorDetail {
  field?: string;
  message: string;
}

export function createZodErrorDetails(error: ZodError): ApiErrorDetail[] {
  return error.issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join('.') : undefined,
    message: issue.message,
  }));
}

export function parseWithSchema<T>(schema: ZodType, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw ApiException.validation(createZodErrorDetails(result.error));
  }
  return result.data as T;
}
