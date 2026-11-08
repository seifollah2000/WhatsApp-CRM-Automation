import { CallHandler, ExecutionContext, Injectable, type NestInterceptor } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import type { AuthenticatedRequest } from '../types/authenticated-request';

@Injectable()
export class RequestContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const response = context.switchToHttp().getResponse<{
      setHeader(name: string, value: string): void;
    }>();
    const requestId = request.id ?? randomUUID();
    request.id = requestId;
    request.requestStartedAt = Date.now();
    response.setHeader('X-Request-Id', requestId);
    return next.handle().pipe(
      tap(() => {
        const started = request.requestStartedAt;
        if (started) {
          response.setHeader('X-Response-Time', `${Date.now() - started}ms`);
        }
      }),
    );
  }
}
