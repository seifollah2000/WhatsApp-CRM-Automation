import { Injectable } from '@nestjs/common';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';

import { ApiException } from '../../common/errors/api.exception';
import { EncryptionService } from '../crypto/encryption.service';

const ISSUER = 'wa-crm';
const AUDIENCE = 'wa-crm-api';

export interface TokenServiceOptions {
  accessSecret: string;
  accessTTL: number;
  refreshSecret: string;
  refreshTTL: number;
  encryptionKey?: string;
}

export interface AccessTokenPayload {
  sub: string;
  email: string;
  sid: string;
  type: 'access';
  exp?: number;
  nbf?: number;
  iat?: number;
}

export interface RefreshTokenPayload {
  sub: string;
  sid: string;
  fid: string;
  type: 'refresh';
  exp?: number;
  iat?: number;
}

export interface SignedToken {
  token: string;
  expiresIn: number;
}

@Injectable()
export class TokenService {
  private accessSecret: string;
  private refreshSecret: string;
  private accessTTL: number;
  private refreshTTL: number;
  private encryptionKey?: string;
  private encryptionService: EncryptionService;

  configure(options: TokenServiceOptions): void {
    this.accessSecret = options.accessSecret;
    this.refreshSecret = options.refreshSecret;
    this.accessTTL = options.accessTTL;
    this.refreshTTL = options.refreshTTL;
    this.encryptionKey = options.encryptionKey || '';
  }

  setEncryptionService(encryptionService: EncryptionService): void {
    this.encryptionService = encryptionService;
  }

  signAccess(userId: string, email: string, sessionId: string): SignedToken {
    const payload: AccessTokenPayload = { sub: userId, email, sid: sessionId, type: 'access' };
    const options: SignOptions = {
      algorithm: 'HS256',
      expiresIn: this.accessTTL,
      issuer: ISSUER,
      audience: AUDIENCE,
    };
    return {
      token: jwt.sign(payload, this.accessSecret, options),
      expiresIn: this.accessTTL,
    };
  }

  signRefresh(userId: string, sessionId: string, familyId: string): SignedToken {
    const payload: RefreshTokenPayload = {
      sub: userId,
      sid: sessionId,
      fid: familyId,
      type: 'refresh',
    };
    const options: SignOptions = {
      algorithm: 'HS256',
      expiresIn: this.refreshTTL,
      issuer: ISSUER,
      audience: AUDIENCE,
    };
    return {
      token: jwt.sign(payload, this.refreshSecret, options),
      expiresIn: this.refreshTTL,
    };
  }

  verifyAccess(token: string): AccessTokenPayload {
    const payload = this.verify(token, this.accessSecret);
    if (payload.type !== 'access' || !payload.sub || !payload.sid) {
      throw new ApiException('TOKEN_INVALID', 'Invalid access token', 401);
    }
    return payload as AccessTokenPayload;
  }

  verifyRefresh(token: string): RefreshTokenPayload {
    const payload = this.verify(token, this.refreshSecret);
    if (payload.type !== 'refresh' || !payload.sub || !payload.sid || !payload.fid) {
      throw new ApiException('TOKEN_INVALID', 'Invalid refresh token', 401);
    }
    return payload as RefreshTokenPayload;
  }

  encrypt(value: string): string {
    if (!this.encryptionKey) {
      return value;
    }
    return this.encryptionService.encrypt(value);
  }

  decrypt(value: string): string {
    if (!this.encryptionKey) {
      return value;
    }
    return this.encryptionService.decrypt(value);
  }

  private verify(token: string, secret: string): JwtPayload & { type?: string } {
    try {
      const decoded = jwt.verify(token, secret, {
        algorithms: ['HS256'],
        issuer: ISSUER,
        audience: AUDIENCE,
      });
      if (typeof decoded === 'string') {
        throw new ApiException('TOKEN_INVALID', 'Invalid token payload', 401);
      }
      return decoded;
    } catch (error) {
      if (error instanceof ApiException) throw error;
      if (error instanceof jwt.TokenExpiredError) {
        throw new ApiException('TOKEN_EXPIRED', 'Token has expired', 401);
      }
      throw new ApiException('TOKEN_INVALID', 'Invalid token', 401);
    }
  }
}
