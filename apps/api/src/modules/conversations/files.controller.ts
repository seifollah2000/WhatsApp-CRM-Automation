import { Controller, Get, Header, Param, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../common/decorators/metadata.decorators';
import { StorageService } from '../../infrastructure/storage/storage.service';

const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
  zip: 'application/zip',
};

/**
 * Public media delivery for WhatsApp attachments. Keys are random UUIDs scoped
 * per WhatsApp account, so URLs are unguessable; no directory listing exists.
 * Meta must be able to fetch these URLs without an API token.
 */
@ApiExcludeController()
@Controller('files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  @Public()
  @Get(':scope/:filename')
  @Header('X-Content-Type-Options', 'nosniff')
  async get(
    @Param('scope') scope: string,
    @Param('filename') filename: string,
    @Res() response: Response,
  ): Promise<void> {
    if (!/^[a-zA-Z0-9_-]+$/.test(scope) || !/^[a-zA-Z0-9._-]+$/.test(filename)) {
      response.status(400).send('Invalid file path');
      return;
    }
    const key = `${scope}/${filename}`;
    try {
      const stream = await this.storage.getStream(key);
      const extension = filename.split('.').pop()?.toLowerCase() ?? '';
      response.setHeader(
        'Content-Type',
        MIME_BY_EXTENSION[extension] ?? 'application/octet-stream',
      );
      response.setHeader('Cache-Control', 'private, max-age=86400');
      response.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      stream.on('error', () => {
        if (!response.headersSent) response.status(404).end();
      });
      stream.pipe(response);
    } catch {
      response.status(404).send('File not found');
    }
  }
}
