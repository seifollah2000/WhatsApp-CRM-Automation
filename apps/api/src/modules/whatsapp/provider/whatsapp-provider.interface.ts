export type ProviderKind = 'META_CLOUD' | 'MOCK';
export type MediaKind = 'image' | 'document' | 'audio' | 'video';

export interface ProviderCredentials {
  phoneNumberId: string;
  wabaId: string;
  apiVersion: string;
  accessToken: string;
  appSecret?: string;
}

export interface ProviderSendResult {
  providerMessageId: string;
  simulated: boolean;
  raw: Record<string, unknown>;
}

export interface ProviderTemplate {
  id: string;
  name: string;
  language: string;
  category: string;
  status: string;
  components: unknown[];
  rejectedReason?: string;
}

export interface ProviderHealth {
  displayName?: string;
  phoneNumber?: string;
  qualityRating?: string;
  simulated: boolean;
}

export interface SendTextOptions {
  to: string;
  text: string;
  previewUrl?: boolean;
}

export interface SendTemplateOptions {
  to: string;
  name: string;
  language: string;
  components: unknown[];
}

export interface SendMediaOptions {
  to: string;
  kind: MediaKind;
  link?: string;
  mediaId?: string;
  caption?: string;
  filename?: string;
}

export interface MediaInfo {
  url: string | null;
  mimeType: string | null;
  size: number | null;
}

export interface CreateTemplateOptions {
  name: string;
  language: string;
  category: string;
  components: unknown[];
}

/**
 * Provider boundary. Domain services only depend on this interface, so another
 * official provider can be added without touching conversations or campaigns.
 */
export interface WhatsAppProvider {
  readonly kind: ProviderKind;
  sendText(credentials: ProviderCredentials, options: SendTextOptions): Promise<ProviderSendResult>;
  sendTemplate(
    credentials: ProviderCredentials,
    options: SendTemplateOptions,
  ): Promise<ProviderSendResult>;
  sendMedia(
    credentials: ProviderCredentials,
    options: SendMediaOptions,
  ): Promise<ProviderSendResult>;
  uploadMedia(
    credentials: ProviderCredentials,
    buffer: Buffer,
    mimeType: string,
    filename: string,
  ): Promise<{ mediaId: string }>;
  getMedia(credentials: ProviderCredentials, mediaId: string): Promise<MediaInfo>;
  downloadMedia?(
    credentials: ProviderCredentials,
    mediaId: string,
  ): Promise<{ buffer: Buffer; mimeType: string | null }>;
  listTemplates(credentials: ProviderCredentials): Promise<ProviderTemplate[]>;
  createTemplate(
    credentials: ProviderCredentials,
    options: CreateTemplateOptions,
  ): Promise<ProviderTemplate>;
  verifyCredentials(credentials: ProviderCredentials): Promise<ProviderHealth>;
  markRead(credentials: ProviderCredentials, providerMessageId: string): Promise<void>;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number,
    public readonly transient: boolean,
    public readonly retryAfterSeconds?: number,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
}
