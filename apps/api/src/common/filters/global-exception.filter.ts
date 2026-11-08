import {
  ArgumentsHost,
  Catch,
  HttpException,
  HttpStatus,
  type ExceptionFilter,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { ZodError } from 'zod';
import { ApiException, type ApiErrorCode } from '../errors/api.exception';
import type { AuthenticatedRequest } from '../types/authenticated-request';
import { createZodErrorDetails } from '../utils/zod';

interface ErrorEnvelope {
  statusCode: number;
  code: ApiErrorCode;
  message: string;
  details?: Array<{ field?: string; message: string }>;
  requestId?: string;
  timestamp: string;
  path: string;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<AuthenticatedRequest>();
    const response = context.getResponse<Response>();
    if (response.headersSent) return;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: ApiErrorCode = 'INTERNAL_ERROR';
    let message = 'An unexpected error occurred. Please try again.';
    let details: Array<{ field?: string; message: string }> | undefined;

    if (exception instanceof ApiException) {
      status = exception.getStatus();
      code = exception.code;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof ZodError) {
      status = HttpStatus.UNPROCESSABLE_ENTITY;
      code = 'VALIDATION_ERROR';
      message = 'Validation failed';
      details = createZodErrorDetails(exception);
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
      } else if (body && typeof body === 'object') {
        const record = body as Record<string, unknown>;
        const rawMessage = record.message;
        message = Array.isArray(rawMessage)
          ? 'Validation failed'
          : typeof rawMessage === 'string'
            ? rawMessage
            : exception.message;
        if (Array.isArray(rawMessage)) {
          details = rawMessage.map((item) => ({ message: String(item) }));
        }
        if (typeof record.code === 'string') code = record.code as ApiErrorCode;
      }
      if (code === 'INTERNAL_ERROR') code = codeForStatus(status);
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      const mapped = mapPrismaError(exception);
      status = mapped.status;
      code = mapped.code;
      message = mapped.message;
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      code = 'VALIDATION_ERROR';
      message = 'Invalid data supplied to the database layer';
    }

    const requestId = request.id;
    const path = request.originalUrl ?? request.url;
    const envelope: ErrorEnvelope = {
      statusCode: status,
      code,
      message,
      ...(details ? { details } : {}),
      ...(requestId ? { requestId } : {}),
      timestamp: new Date().toISOString(),
      path,
    };

    const logContext = { status, code, path, requestId };
    if (status >= 500) {
      console.error(
        JSON.stringify({
          level: 'error',
          ...logContext,
          error: (exception as Error)?.message,
          stack: (exception as Error)?.stack,
        }),
      );
    } else if (status !== HttpStatus.UNAUTHORIZED) {
      console.warn(JSON.stringify({ level: 'warn', ...logContext }));
    }

    if (requestId) response.setHeader('X-Request-Id', requestId);
    response.status(status).json(envelope);
  }
}

function codeForStatus(status: number): ApiErrorCode {
  switch (status) {
    case 400:
      return 'VALIDATION_ERROR';
    case 401:
      return 'UNAUTHENTICATED';
    case 403:
      return 'FORBIDDEN';
    case 404:
      return 'NOT_FOUND';
    case 409:
      return 'CONFLICT';
    case 413:
      return 'PAYLOAD_TOO_LARGE';
    case 415:
      return 'UNSUPPORTED_MEDIA_TYPE';
    case 422:
      return 'VALIDATION_ERROR';
    case 429:
      return 'RATE_LIMITED';
    default:
      return 'INTERNAL_ERROR';
  }
}

function mapPrismaError(error: Prisma.PrismaClientKnownRequestError): {
  status: number;
  code: ApiErrorCode;
  message: string;
} {
  switch (error.code) {
    case 'P2002':
      return {
        status: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        message: 'A record with these values already exists',
      };
    case 'P2025':
      return {
        status: HttpStatus.NOT_FOUND,
        code: 'NOT_FOUND',
        message: 'The requested record was not found',
      };
    case 'P2003':
      return {
        status: HttpStatus.BAD_REQUEST,
        code: 'VALIDATION_ERROR',
        message: 'The operation references a missing record',
      };
    default:
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        code: 'INTERNAL_ERROR',
        message: 'Database operation failed',
      };
  }
}
