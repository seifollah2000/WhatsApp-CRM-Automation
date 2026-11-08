import { Injectable } from '@nestjs/common';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { env } from '../../config/env';

export interface StoredFile {
  key: string;
  url: string;
  size: number;
  mimeType: string;
}

/**
 * S3-compatible storage abstraction with a local-disk driver for single-node
 * installations. Object keys must never contain tenant-controlled path segments.
 */
@Injectable()
export class StorageService {
  private readonly s3: S3Client | null;
  private readonly root: string;

  constructor() {
    this.root = resolve(env.UPLOAD_DIR);
    this.s3 =
      env.STORAGE_DRIVER === 's3'
        ? new S3Client({
            region: env.S3_REGION,
            endpoint: env.S3_ENDPOINT,
            forcePathStyle: env.S3_FORCE_PATH_STYLE,
            credentials:
              env.S3_ACCESS_KEY_ID && env.S3_SECRET_ACCESS_KEY
                ? {
                    accessKeyId: env.S3_ACCESS_KEY_ID,
                    secretAccessKey: env.S3_SECRET_ACCESS_KEY,
                  }
                : undefined,
          })
        : null;
    if (env.STORAGE_DRIVER === 's3' && (!env.S3_BUCKET || !env.S3_ENDPOINT)) {
      throw new Error('S3_BUCKET and S3_ENDPOINT are required when STORAGE_DRIVER=s3');
    }
  }

  get driver(): 'local' | 's3' {
    return env.STORAGE_DRIVER;
  }

  async put(key: string, body: Buffer, mimeType: string): Promise<StoredFile> {
    const safeKey = this.sanitizeKey(key);
    if (this.s3) {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: env.S3_BUCKET,
          Key: safeKey,
          Body: body,
          ContentType: mimeType,
        }),
      );
    } else {
      const target = this.localPath(safeKey);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, body);
    }
    return { key: safeKey, url: this.publicUrl(safeKey), size: body.byteLength, mimeType };
  }

  async getStream(key: string): Promise<Readable> {
    const safeKey = this.sanitizeKey(key);
    if (this.s3) {
      const result = await this.s3.send(
        new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: safeKey }),
      );
      if (!result.Body) throw new Error('Object body is empty');
      return result.Body as Readable;
    }
    const target = this.localPath(safeKey);
    await stat(target);
    return createReadStream(target);
  }

  async getBuffer(key: string): Promise<Buffer> {
    const safeKey = this.sanitizeKey(key);
    if (this.s3) {
      const result = await this.s3.send(
        new GetObjectCommand({ Bucket: env.S3_BUCKET, Key: safeKey }),
      );
      if (!result.Body) throw new Error('Object body is empty');
      const chunks: Buffer[] = [];
      for await (const chunk of result.Body as Readable) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
      }
      return Buffer.concat(chunks);
    }
    return readFile(this.localPath(safeKey));
  }

  async delete(key: string): Promise<void> {
    const safeKey = this.sanitizeKey(key);
    if (this.s3) {
      const { DeleteObjectCommand } = await import('@aws-sdk/client-s3');
      await this.s3.send(new DeleteObjectCommand({ Bucket: env.S3_BUCKET, Key: safeKey }));
      return;
    }
    await unlink(this.localPath(safeKey)).catch(() => undefined);
  }

  publicUrl(key: string): string {
    const safeKey = this.sanitizeKey(key);
    if (this.s3) {
      if (env.S3_PUBLIC_URL) return `${env.S3_PUBLIC_URL.replace(/\/$/, '')}/${safeKey}`;
      return `${env.API_URL}/api/v1/files/${safeKey}`;
    }
    return `${env.API_URL}/api/v1/files/${safeKey}`;
  }

  async writeStreamToFile(key: string, source: Readable): Promise<number> {
    const target = this.localPath(this.sanitizeKey(key));
    await mkdir(dirname(target), { recursive: true });
    await pipeline(source, createWriteStream(target));
    const info = await stat(target);
    return info.size;
  }

  private sanitizeKey(key: string): string {
    const cleaned = normalize(key).replace(/\\/g, '/');
    if (cleaned.includes('..') || cleaned.startsWith('/')) {
      throw new Error('Invalid storage key');
    }
    return cleaned;
  }

  private localPath(key: string): string {
    const target = join(this.root, key);
    if (!target.startsWith(this.root)) throw new Error('Invalid storage path');
    return target;
  }
}
