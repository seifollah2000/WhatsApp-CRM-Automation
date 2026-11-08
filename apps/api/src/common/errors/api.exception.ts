import { HttpException, HttpStatus } from '@nestjs/common';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHENTICATED'
  | 'INVALID_CREDENTIALS'
  | 'EMAIL_NOT_VERIFIED'
  | 'ACCOUNT_SUSPENDED'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_INVALID'
  | 'REFRESH_REUSE_DETECTED'
  | 'FORBIDDEN'
  | 'TENANT_REQUIRED'
  | 'TENANT_NOT_FOUND'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'DUPLICATE_CONTACT'
  | 'RATE_LIMITED'
  | 'CONSENT_REQUIRED'
  | 'SERVICE_WINDOW_CLOSED'
  | 'WHATSAPP_NOT_CONFIGURED'
  | 'WHATSAPP_PROVIDER_ERROR'
  | 'TEMPLATE_NOT_APPROVED'
  | 'CAMPAIGN_NOT_SENDABLE'
  | 'WORKFLOW_INVALID'
  | 'REGISTRATION_DISABLED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'INTERNAL_ERROR';

export interface ErrorDetail {
  field?: string;
  message: string;
}

/**
 * Application error with a stable machine-readable code. The global exception
 * filter renders it as the standard API error envelope.
 */
export class ApiException extends HttpException {
  constructor(
    public readonly code: ApiErrorCode,
    message: string,
    status: HttpStatus = HttpStatus.BAD_REQUEST,
    public readonly details?: ErrorDetail[],
  ) {
    super({ code, message, details }, status);
  }

  static unauthorized(message = 'Authentication required'): ApiException {
    return new ApiException('UNAUTHENTICATED', message, HttpStatus.UNAUTHORIZED);
  }

  static forbidden(message = 'You do not have permission to perform this action'): ApiException {
    return new ApiException('FORBIDDEN', message, HttpStatus.FORBIDDEN);
  }

  static notFound(message = 'Resource not found'): ApiException {
    return new ApiException('NOT_FOUND', message, HttpStatus.NOT_FOUND);
  }

  static conflict(code: ApiErrorCode, message: string): ApiException {
    return new ApiException(code, message, HttpStatus.CONFLICT);
  }

  static validation(details: ErrorDetail[], message = 'Validation failed'): ApiException {
    return new ApiException('VALIDATION_ERROR', message, HttpStatus.UNPROCESSABLE_ENTITY, details);
  }
}
