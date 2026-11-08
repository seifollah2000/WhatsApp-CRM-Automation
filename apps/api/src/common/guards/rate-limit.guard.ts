import { CanActivate, ExecutionContext, Injectable, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { env } from '../../config/env';
import { RedisService } from '../../infrastructure/redis/redis.service';
import { ApiException } from '../errors/api.exception';
import { RATE_LIMIT_KEY, type RateLimitOptions } from '../decorators/metadata.decorators';
import type { AuthenticatedRequest } from '../types/authenticated-request';

/**
 * Distributed fixed-window rate limiter backed by Redis. Fails open if Redis is
 * unavailable so a cache outage does not take the API down; the failure is
 * logged and should be alerted on.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly logger = new Logger(RateLimitGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (env.NODE_ENV === 'test') return true;
    const options = this.reflector.getAllAndOverride<RateLimitOptions>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]) ?? {
      points: env.RATE_LIMIT_DEFAULT_POINTS,
      windowSeconds: env.RATE_LIMIT_WINDOW_SECONDS,
      scope: 'default',
    };

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const route = `${request.method}:${request.route?.path ?? request.path}`;
    const identity = request.auth?.userId ?? request.ip ?? 'unknown';
    const key = `ratelimit:${options.scope ?? 'default'}:${identity}:${route}`;

    try {
      const { count, ttlSeconds } = await this.redis.incrementWindow(key, options.windowSeconds);
      if (count > options.points) {
        throw new ApiException(
          'RATE_LIMITED',
          'Too many requests. Please try again shortly.',
          429,
          [{ message: `Retry after ${ttlSeconds} seconds` }],
        );
      }
    } catch (error) {
      if (error instanceof ApiException) throw error;
      this.logger.warn(`Rate limiter unavailable, allowing request: ${(error as Error).message}`);
    }
    return true;
  }
}
