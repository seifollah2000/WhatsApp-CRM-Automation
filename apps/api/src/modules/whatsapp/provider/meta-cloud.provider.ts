import { Injectable, Logger } from '@nestjs/common';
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

const GRAPH_BASE = 'https://graph.facebook.com';
const TRANSIENT_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

interface MetaErrorBody {
  error?: {
    message?: string;
    type?: string;
    code?: number;
    error_subcode?: number;
    error_data?: { details?: string };
    fbtrace_id?: string;
  };
}

/**
 * Official Meta WhatsApp Business Cloud API adapter.
 * https://developers.facebook.com/docs/whatsapp/cloud-api
 */
@Injectable()
export class MetaCloudProvider implements WhatsAppProvider {
  readonly kind: ProviderKind = 'META_CLOUD';
  private readonly logger = new Logger(MetaCloudProvider.name);

  async sendText(
    credentials: ProviderCredentials,
    options: SendTextOptions,
  ): Promise<ProviderSendResult> {
    return this.sendMessage(credentials, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizeRecipient(options.to),
      type: 'text',
      text: { body: options.text, preview_url: options.previewUrl ?? false },
    });
  }

  async sendTemplate(
    credentials: ProviderCredentials,
    options: SendTemplateOptions,
  ): Promise<ProviderSendResult> {
    return this.sendMessage(credentials, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizeRecipient(options.to),
      type: 'template',
      template: {
        name: options.name,
        language: { code: options.language },
        ...(options.components.length > 0 ? { components: options.components } : {}),
      },
    });
  }

  async sendMedia(
    credentials: ProviderCredentials,
    options: SendMediaOptions,
  ): Promise<ProviderSendResult> {
    const mediaObject: Record<string, unknown> = {};
    if (options.mediaId) mediaObject.id = options.mediaId;
    else if (options.link) mediaObject.link = options.link;
    else throw new ProviderError('Media requires an id or a link', 'MEDIA_MISSING', 400, false);
    if (options.caption && options.kind !== 'audio') mediaObject.caption = options.caption;
    if (options.filename && options.kind === 'document') mediaObject.filename = options.filename;

    return this.sendMessage(credentials, {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: normalizeRecipient(options.to),
      type: options.kind,
      [options.kind]: mediaObject,
    });
  }

  async uploadMedia(
    credentials: ProviderCredentials,
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ): Promise<{ mediaId: string }> {
    const form = new FormData();
    form.append('messaging_product', 'whatsapp');
    form.append('type', mimeType);
    form.append('file', new Blob([new Uint8Array(buffer)], { type: mimeType }), filename);

    const response = await this.request(
      `${GRAPH_BASE}/${credentials.apiVersion}/${credentials.phoneNumberId}/media`,
      credentials,
      { method: 'POST', body: form },
    );
    const body = (await response.json()) as { id?: string } & MetaErrorBody;
    if (!body.id) {
      throw new ProviderError('Meta did not return a media id', 'MEDIA_UPLOAD_FAILED', 502, true);
    }
    return { mediaId: body.id };
  }

  async getMedia(credentials: ProviderCredentials, mediaId: string): Promise<MediaInfo> {
    const response = await this.request(
      `${GRAPH_BASE}/${credentials.apiVersion}/${mediaId}`,
      credentials,
      { method: 'GET' },
    );
    const body = (await response.json()) as {
      url?: string;
      mime_type?: string;
      file_size?: number;
    } & MetaErrorBody;
    return {
      url: body.url ?? null,
      mimeType: body.mime_type ?? null,
      size: body.file_size ?? null,
    };
  }

  /** Downloads provider media bytes using the account access token. */
  async downloadMedia(
    credentials: ProviderCredentials,
    mediaId: string,
  ): Promise<{ buffer: Buffer; mimeType: string | null }> {
    const media = await this.getMedia(credentials, mediaId);
    if (!media.url) throw new ProviderError('Media URL unavailable', 'MEDIA_NOT_FOUND', 404, false);
    const response = await fetch(media.url, {
      headers: { Authorization: `Bearer ${credentials.accessToken}` },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      throw new ProviderError(
        `Failed to download media (${response.status})`,
        'MEDIA_DOWNLOAD_FAILED',
        response.status,
        TRANSIENT_STATUSES.has(response.status),
      );
    }
    return { buffer: Buffer.from(await response.arrayBuffer()), mimeType: media.mimeType };
  }

  async listTemplates(credentials: ProviderCredentials): Promise<ProviderTemplate[]> {
    const response = await this.request(
      `${GRAPH_BASE}/${credentials.apiVersion}/${credentials.wabaId}/message_templates?fields=id,name,language,category,status,components,rejected_reason&limit=200`,
      credentials,
      { method: 'GET' },
    );
    const body = (await response.json()) as {
      data?: Array<{
        id: string;
        name: string;
        language: string;
        category: string;
        status: string;
        components: unknown[];
        rejected_reason?: string;
      }>;
    } & MetaErrorBody;
    return (body.data ?? []).map((template) => ({
      id: template.id,
      name: template.name,
      language: template.language,
      category: template.category,
      status: template.status,
      components: template.components ?? [],
      ...(template.rejected_reason ? { rejectedReason: template.rejected_reason } : {}),
    }));
  }

  async createTemplate(
    credentials: ProviderCredentials,
    options: CreateTemplateOptions,
  ): Promise<ProviderTemplate> {
    const response = await this.request(
      `${GRAPH_BASE}/${credentials.apiVersion}/${credentials.wabaId}/message_templates`,
      credentials,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: options.name,
          language: options.language,
          category: options.category,
          components: options.components,
        }),
      },
    );
    const body = (await response.json()) as {
      id?: string;
      name?: string;
      language?: string;
      category?: string;
      status?: string;
      components?: unknown[];
    } & MetaErrorBody;
    if (!body.id) {
      throw new ProviderError(
        'Meta did not return a template id',
        'TEMPLATE_CREATE_FAILED',
        502,
        true,
      );
    }
    return {
      id: body.id,
      name: body.name ?? options.name,
      language: body.language ?? options.language,
      category: body.category ?? options.category,
      status: body.status ?? 'PENDING',
      components: body.components ?? options.components,
    };
  }

  async verifyCredentials(credentials: ProviderCredentials): Promise<ProviderHealth> {
    const response = await this.request(
      `${GRAPH_BASE}/${credentials.apiVersion}/${credentials.phoneNumberId}?fields=display_phone_number,verified_name,quality_rating`,
      credentials,
      { method: 'GET' },
    );
    const body = (await response.json()) as {
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
    } & MetaErrorBody;
    return {
      displayName: body.verified_name,
      phoneNumber: body.display_phone_number,
      qualityRating: body.quality_rating,
      simulated: false,
    };
  }

  async markRead(credentials: ProviderCredentials, providerMessageId: string): Promise<void> {
    await this.sendMessage(credentials, {
      messaging_product: 'whatsapp',
      status: 'read',
      message_id: providerMessageId,
    });
  }

  private async sendMessage(
    credentials: ProviderCredentials,
    payload: Record<string, unknown>,
  ): Promise<ProviderSendResult> {
    const response = await this.request(
      `${GRAPH_BASE}/${credentials.apiVersion}/${credentials.phoneNumberId}/messages`,
      credentials,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    const body = (await response.json()) as {
      messages?: Array<{ id: string; message_status?: string }>;
    } & MetaErrorBody;
    const message = body.messages?.[0];
    if (!message?.id) {
      throw new ProviderError(
        'Meta response did not include a message id',
        'PROVIDER_INVALID_RESPONSE',
        502,
        true,
        undefined,
        { body },
      );
    }
    return {
      providerMessageId: message.id,
      simulated: false,
      raw: { message_status: message.message_status ?? 'accepted' },
    };
  }

  private async request(
    url: string,
    credentials: ProviderCredentials,
    init: RequestInit,
  ): Promise<Response> {
    let response: Response;
    try {
      response = await fetch(url, {
        ...init,
        headers: {
          Authorization: `Bearer ${credentials.accessToken}`,
          ...(init.headers ?? {}),
        },
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      throw new ProviderError(
        `Meta API request failed: ${(error as Error).message}`,
        'PROVIDER_NETWORK_ERROR',
        503,
        true,
      );
    }

    if (!response.ok) {
      let parsed: MetaErrorBody = {};
      try {
        parsed = (await response.json()) as MetaErrorBody;
      } catch {
        parsed = {};
      }
      const error = parsed.error;
      const retryAfterHeader = response.headers.get('retry-after');
      const retryAfter = retryAfterHeader ? Number(retryAfterHeader) : undefined;
      const message =
        error?.error_data?.details ?? error?.message ?? `Meta API returned HTTP ${response.status}`;
      this.logger.warn(
        `Meta API error status=${response.status} code=${error?.code ?? 'unknown'} subcode=${error?.error_subcode ?? 'none'}`,
      );
      throw new ProviderError(
        message,
        error?.code ? `META_${error.code}` : `HTTP_${response.status}`,
        response.status,
        TRANSIENT_STATUSES.has(response.status) || response.status === 401,
        Number.isFinite(retryAfter) ? retryAfter : undefined,
        {
          type: error?.type ?? null,
          subcode: error?.error_subcode ?? null,
          traceId: error?.fbtrace_id ?? null,
        },
      );
    }
    return response;
  }
}

function normalizeRecipient(phone: string): string {
  return phone.replace(/^\+/, '').replace(/\D/g, '');
}
