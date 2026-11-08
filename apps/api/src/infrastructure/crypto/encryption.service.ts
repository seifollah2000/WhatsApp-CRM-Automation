import { Injectable, Logger } from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { env } from '../../config/env';

/**
 * Application-level secret encryption (AES-256-GCM) and hashing helpers.
 * Plaintext secrets never reach the database, logs, or API responses.
 */
@Injectable()
export class EncryptionService {
  private readonly logger = new Logger(EncryptionService.name);
  private readonly key: Buffer;

  constructor() {
    this.key = /^[0-9a-fA-F]{64}$/.test(env.ENCRYPTION_KEY)
      ? Buffer.from(env.ENCRYPTION_KEY, 'hex')
      : Buffer.from(env.ENCRYPTION_KEY, 'base64');
    if (this.key.length !== 32) {
      throw new Error('ENCRYPTION_KEY must decode to 32 bytes');
    }
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `v1.${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
  }

  decrypt(payload: string): string {
    const parts = payload.split('.');
    if (parts.length !== 4 || parts[0] !== 'v1') {
      throw new Error('Unsupported encrypted payload format');
    }
    const [, ivPart, tagPart, dataPart] = parts;
    if (!ivPart || !tagPart || !dataPart) throw new Error('Malformed encrypted payload');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(ivPart, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64url')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }

  /** One-way hash for refresh tokens, reset tokens and verify tokens. */
  hashToken(token: string): string {
    return createHash('sha256').update(token, 'utf8').digest('hex');
  }

  /** Constant-time comparison for hashed token lookups. */
  safeEqual(a: string, b: string): boolean {
    const bufferA = Buffer.from(a);
    const bufferB = Buffer.from(b);
    if (bufferA.length !== bufferB.length) return false;
    return timingSafeEqual(bufferA, bufferB);
  }

  hmacSha256(payload: string | Buffer, secret: string): string {
    return createHmac('sha256', secret).update(payload).digest('hex');
  }

  verifyMetaSignature(
    rawBody: Buffer,
    signatureHeader: string | undefined,
    appSecret: string,
  ): boolean {
    if (!signatureHeader || !signatureHeader.startsWith('sha256=')) return false;
    const expected = `sha256=${this.hmacSha256(rawBody, appSecret)}`;
    return this.safeEqual(expected, signatureHeader.trim());
  }

  randomToken(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
  }

  maskSecret(secret: string | null | undefined): string | null {
    if (!secret) return null;
    if (secret.length <= 8) return '••••••••';
    return `${secret.slice(0, 3)}••••••••${secret.slice(-4)}`;
  }

  /** Safe logging helper: never include payload contents. */
  redacted(value: unknown): string {
    try {
      return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);
    } catch (error) {
      this.logger.warn(`Failed to hash value for logging: ${(error as Error).message}`);
      return 'unavailable';
    }
  }
}
