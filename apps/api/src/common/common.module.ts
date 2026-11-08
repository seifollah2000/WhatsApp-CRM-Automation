/**
 * Common Module - NestJS shared module for guards, pipes, filters, and interceptors
 *
 * This module wires up all the shared cross-cutting concerns that need to be
 * available throughout the entire application, not just specific feature
 * modules.
 *
 * Note: JWT token handling is done via TokensModule (infrastructure/tokens)
 *
 * Import this module in your main AppModule to activate:
 * - Global guards (JWT auth, tenant isolation, permissions, rate limiting)
 * - Global filters (exception handling)
 * - Global interceptors (request context injection)
 *
 * `ZodValidationPipe` is intentionally NOT registered globally: it requires a
 * per-route Zod schema, so controllers instantiate it explicitly, e.g.
 * `@Body(new ZodValidationPipe(loginSchema))`.
 */

import { Global, Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { PermissionsGuard } from './guards/permissions.guard';
import { TenantGuard } from './guards/tenant.guard';
import { RateLimitGuard } from './guards/rate-limit.guard';
import { GlobalExceptionFilter } from './filters/global-exception.filter';
import { RequestContextInterceptor } from './interceptors/request-context.interceptor';

@Global()
@Module({
  providers: [
    // Concrete providers. Registering the classes (instead of only APP_* tokens)
    // lets Nest export them and lets feature modules inject them when needed.
    JwtAuthGuard,
    PermissionsGuard,
    TenantGuard,
    RateLimitGuard,
    RequestContextInterceptor,
    GlobalExceptionFilter,

    // Global registration order defines guard execution order.
    // TenantGuard must run before PermissionsGuard because it resolves the
    // caller's active membership (`request.membership`) that permission checks
    // depend on.
    { provide: APP_GUARD, useExisting: JwtAuthGuard },
    { provide: APP_GUARD, useExisting: TenantGuard },
    { provide: APP_GUARD, useExisting: PermissionsGuard },
    { provide: APP_GUARD, useExisting: RateLimitGuard },
    { provide: APP_INTERCEPTOR, useExisting: RequestContextInterceptor },
    { provide: APP_FILTER, useExisting: GlobalExceptionFilter },
  ],
  exports: [
    JwtAuthGuard,
    PermissionsGuard,
    TenantGuard,
    RateLimitGuard,
    RequestContextInterceptor,
    GlobalExceptionFilter,
  ],
})
export class CommonModule {}
