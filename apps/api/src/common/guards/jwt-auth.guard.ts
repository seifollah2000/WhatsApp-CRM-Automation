import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../types/authenticated-request';
import { IS_PUBLIC_KEY } from '../decorators/metadata.decorators';
import { TokenService } from '../../infrastructure/tokens/token.service';
import { ApiException } from '../errors/api.exception';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const header = request.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      throw ApiException.unauthorized('Missing bearer token');
    }
    const token = header.slice('Bearer '.length).trim();
    if (!token) throw ApiException.unauthorized('Missing bearer token');

    const payload = this.tokens.verifyAccess(token);
    request.auth = {
      userId: payload.sub,
      email: payload.email,
      sessionId: payload.sid,
    };
    return true;
  }
}
