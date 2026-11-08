import type { ArgumentMetadata, PipeTransform } from '@nestjs/common';
import type { ZodType } from 'zod';
import { ApiException } from '../errors/api.exception';
import { createZodErrorDetails } from '../utils/zod';

/**
 * Validates and coerces a request part (body, query, params) against a Zod
 * schema. Schemas are shared with the web client through @wa-crm/validation.
 */
export class ZodValidationPipe implements PipeTransform {
  constructor(private readonly schema: ZodType) {}

  transform(value: unknown, _metadata: ArgumentMetadata): unknown {
    const result = this.schema.safeParse(value);
    if (!result.success) {
      throw ApiException.validation(createZodErrorDetails(result.error));
    }
    return result.data;
  }
}
