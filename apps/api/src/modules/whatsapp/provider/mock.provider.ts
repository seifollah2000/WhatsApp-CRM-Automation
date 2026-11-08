import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import {
  ProviderError,
  type CreateTemplateOptions,
  type MediaInfo,
  type ProviderCredentials,
  type ProviderHealth,
  type ProviderKind,
  type ProviderSendResult,
  type ProviderTemplate,
  type SendMediaOptions,
  type SendTemplateOptions,
  type SendTextOptions,
  type WhatsAppProvider,
} from './whatsapp-provider.interface';

/**
 * Development-only mock adapter. Responses are explicitly marked `simulated`
 * and persisted with `simulated=true`; the UI labels them. This adapter is
 * rejected by environment validation in production.
 */
@Injectable()
export class MockWhatsappProvider implements WhatsAppProvider {
  readonly kind: ProviderKind = 'MOCK';

  async sendText(
    _credentials: ProviderCredentials,
    _options: SendTextOptions,
  ): Promise<ProviderSendResult> {
    return this.simulatedResult('text');
  }

  async sendTemplate(
    _credentials: ProviderCredentials,
    _options: SendTemplateOptions,
  ): Promise<ProviderSendResult> {
    return this.simulatedResult('template');
  }

  async sendMedia(
    _credentials: ProviderCredentials,
    _options: SendMediaOptions,
  ): Promise<ProviderSendResult> {
    return this.simulatedResult('media');
  }

  async uploadMedia(
    _credentials: ProviderCredentials,
    _buffer: Buffer,
    _mimeType: string,
    _filename: string,
  ): Promise<{ mediaId: string }> {
    return { mediaId: `mock_media_${randomUUID()}` };
  }

  async getMedia(_credentials: ProviderCredentials, _mediaId: string): Promise<MediaInfo> {
    return { url: null, mimeType: null, size: null };
  }

  async listTemplates(_credentials: ProviderCredentials): Promise<ProviderTemplate[]> {
    return [];
  }

  async createTemplate(
    _credentials: ProviderCredentials,
    _options: CreateTemplateOptions,
  ): Promise<ProviderTemplate> {
    throw new ProviderError(
      'Template submission to Meta is disabled while the mock provider is active',
      'MOCK_PROVIDER_TEMPLATE_UNSUPPORTED',
      400,
      false,
    );
  }

  async verifyCredentials(_credentials: ProviderCredentials): Promise<ProviderHealth> {
    return {
      displayName: 'Mock WhatsApp (development only)',
      phoneNumber: 'Simulated',
      qualityRating: 'SIMULATED',
      simulated: true,
    };
  }

  async markRead(_credentials: ProviderCredentials, _providerMessageId: string): Promise<void> {
    return undefined;
  }

  private simulatedResult(kind: string): ProviderSendResult {
    return {
      providerMessageId: `mock_${kind}_${randomUUID()}`,
      simulated: true,
      raw: { simulated: true, kind, note: 'No message was sent to WhatsApp' },
    };
  }
}
