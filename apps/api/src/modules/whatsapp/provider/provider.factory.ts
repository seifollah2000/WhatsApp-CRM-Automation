import { Injectable } from '@nestjs/common';
import { env } from '../../../config/env';
import { MetaCloudProvider } from './meta-cloud.provider';
import { MockWhatsappProvider } from './mock.provider';
import type { ProviderKind, WhatsAppProvider } from './whatsapp-provider.interface';

@Injectable()
export class ProviderFactory {
  constructor(
    private readonly meta: MetaCloudProvider,
    private readonly mock: MockWhatsappProvider,
  ) {}

  /**
   * The provider is selected per account, but the deployment-level switch lets
   * developers run the whole product against the clearly labelled mock adapter.
   */
  get(kind: ProviderKind): WhatsAppProvider {
    if (env.WHATSAPP_PROVIDER === 'mock' || kind === 'MOCK') return this.mock;
    return this.meta;
  }
}
