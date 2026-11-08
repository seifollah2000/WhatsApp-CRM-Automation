import { Injectable } from '@nestjs/common';
import type { WhatsappAccountDto } from '@wa-crm/shared-types';
import type { WhatsappAccountInput } from '@wa-crm/validation';
import { Prisma, type WhatsappAccount } from '@prisma/client';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EncryptionService } from '../../infrastructure/crypto/encryption.service';
import { ApiException } from '../../common/errors/api.exception';
import { AuditService } from '../audit/audit.service';
import { ProviderFactory } from './provider/provider.factory';
import {
  providerCredentials,
  toWhatsappAccountDto,
  type WhatsappAccountRecord,
} from './whatsapp.mapper';
import { env } from '../../config/env';

export interface AccountHealthResult {
  status: string;
  simulated: boolean;
  displayName?: string;
  phoneNumber?: string;
  qualityRating?: string;
  message: string;
}

@Injectable()
export class WhatsappAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly providers: ProviderFactory,
    private readonly audit: AuditService,
  ) {}

  async list(tenantId: string): Promise<WhatsappAccountDto[]> {
    const accounts = await this.prisma.whatsappAccount.findMany({
      where: { tenantId, deletedAt: null },
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
    return accounts.map((account) => toWhatsappAccountDto(account));
  }

  async get(tenantId: string, id: string): Promise<WhatsappAccountDto> {
    const account = await this.requireAccount(tenantId, id);
    return toWhatsappAccountDto(account);
  }

  async create(
    tenantId: string,
    userId: string,
    input: WhatsappAccountInput,
  ): Promise<WhatsappAccountDto> {
    const existing = await this.prisma.whatsappAccount.findUnique({
      where: { phoneNumberId: input.phoneNumberId },
      select: { id: true, tenantId: true },
    });
    if (existing) {
      throw ApiException.conflict(
        'CONFLICT',
        'This Meta phone number ID is already connected to a workspace',
      );
    }

    const account = await this.prisma.$transaction(async (tx) => {
      const count = await tx.whatsappAccount.count({ where: { tenantId, deletedAt: null } });
      const isDefault = input.isDefault === true || count === 0;
      if (isDefault) {
        await tx.whatsappAccount.updateMany({
          where: { tenantId, isDefault: true },
          data: { isDefault: false },
        });
      }
      return tx.whatsappAccount.create({
        data: {
          tenantId,
          name: input.name,
          phoneNumberId: input.phoneNumberId,
          wabaId: input.wabaId,
          businessId: input.businessId || null,
          phoneNumber: input.phoneNumber ? normalizeAccountPhone(input.phoneNumber) : null,
          displayName: input.displayName || null,
          apiVersion: input.apiVersion,
          provider: env.WHATSAPP_PROVIDER === 'mock' ? 'MOCK' : 'META_CLOUD',
          status: 'PENDING_VERIFICATION',
          isDefault,
          accessTokenEncrypted: input.accessToken
            ? this.encryption.encrypt(input.accessToken)
            : null,
          appSecretEncrypted: input.appSecret ? this.encryption.encrypt(input.appSecret) : null,
          verifyTokenHash: input.verifyToken ? this.encryption.hashToken(input.verifyToken) : null,
        },
      });
    });

    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'whatsapp_account.created',
      entityType: 'WhatsappAccount',
      entityId: account.id,
      metadata: { phoneNumberId: account.phoneNumberId, provider: account.provider },
    });
    return toWhatsappAccountDto(account);
  }

  async update(
    tenantId: string,
    userId: string,
    id: string,
    input: Partial<WhatsappAccountInput>,
  ): Promise<WhatsappAccountDto> {
    const existing = await this.requireAccount(tenantId, id);
    const data: Prisma.WhatsappAccountUncheckedUpdateInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.wabaId !== undefined) data.wabaId = input.wabaId;
    if (input.businessId !== undefined) data.businessId = input.businessId || null;
    if (input.phoneNumber !== undefined) {
      data.phoneNumber = input.phoneNumber ? normalizeAccountPhone(input.phoneNumber) : null;
    }
    if (input.displayName !== undefined) data.displayName = input.displayName || null;
    if (input.apiVersion !== undefined) data.apiVersion = input.apiVersion;
    if (input.accessToken) data.accessTokenEncrypted = this.encryption.encrypt(input.accessToken);
    if (input.appSecret !== undefined) {
      data.appSecretEncrypted = input.appSecret ? this.encryption.encrypt(input.appSecret) : null;
    }
    if (input.verifyToken !== undefined) {
      data.verifyTokenHash = input.verifyToken
        ? this.encryption.hashToken(input.verifyToken)
        : null;
    }
    if (input.isDefault === true && !existing.isDefault) {
      await this.prisma.whatsappAccount.updateMany({
        where: { tenantId, isDefault: true },
        data: { isDefault: false },
      });
      data.isDefault = true;
    } else if (input.isDefault === false && existing.isDefault) {
      data.isDefault = false;
    }
    if (input.phoneNumberId !== undefined && input.phoneNumberId !== existing.phoneNumberId) {
      const clash = await this.prisma.whatsappAccount.findUnique({
        where: { phoneNumberId: input.phoneNumberId },
        select: { id: true },
      });
      if (clash && clash.id !== id) {
        throw ApiException.conflict('CONFLICT', 'This Meta phone number ID is already in use');
      }
      data.phoneNumberId = input.phoneNumberId;
    }

    // A credential or configuration change invalidates the previous health state.
    if (
      input.accessToken !== undefined ||
      input.appSecret !== undefined ||
      input.phoneNumberId !== undefined ||
      input.wabaId !== undefined
    ) {
      data.status = 'PENDING_VERIFICATION';
      data.lastError = null;
    }

    const account = await this.prisma.whatsappAccount.update({ where: { id }, data });
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'whatsapp_account.updated',
      entityType: 'WhatsappAccount',
      entityId: id,
      metadata: {
        fields: Object.keys(input).filter(
          (key) => key !== 'accessToken' && key !== 'appSecret' && key !== 'verifyToken',
        ),
      },
    });
    return toWhatsappAccountDto(account);
  }

  async remove(tenantId: string, userId: string, id: string): Promise<void> {
    const account = await this.requireAccount(tenantId, id);
    const activeConversations = await this.prisma.conversation.count({
      where: { tenantId, whatsappAccountId: id, deletedAt: null, status: { not: 'RESOLVED' } },
    });
    if (activeConversations > 0) {
      throw ApiException.conflict(
        'CONFLICT',
        `Resolve or reassign the ${activeConversations} open conversation(s) before removing this account`,
      );
    }
    await this.prisma.whatsappAccount.update({
      where: { id },
      data: { deletedAt: new Date(), status: 'DISABLED', isDefault: false },
    });
    if (account.isDefault) {
      const next = await this.prisma.whatsappAccount.findFirst({
        where: { tenantId, deletedAt: null },
        orderBy: { createdAt: 'asc' },
      });
      if (next) {
        await this.prisma.whatsappAccount.update({
          where: { id: next.id },
          data: { isDefault: true },
        });
      }
    }
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'whatsapp_account.removed',
      entityType: 'WhatsappAccount',
      entityId: id,
    });
  }

  async verify(tenantId: string, userId: string, id: string): Promise<AccountHealthResult> {
    const account = await this.requireAccount(tenantId, id);
    const credentials = providerCredentials(account, this.encryption, env.META_APP_SECRET);
    if (!credentials) {
      const message = 'Add a permanent Meta access token before verifying this account';
      await this.prisma.whatsappAccount.update({
        where: { id },
        data: { status: 'ERROR', lastError: message },
      });
      throw new ApiException('WHATSAPP_NOT_CONFIGURED', message, 400);
    }

    try {
      const provider = this.providers.get(account.provider === 'MOCK' ? 'MOCK' : 'META_CLOUD');
      const health = await provider.verifyCredentials(credentials);
      await this.prisma.whatsappAccount.update({
        where: { id },
        data: {
          status: 'CONNECTED',
          lastVerifiedAt: new Date(),
          lastError: null,
          displayName: health.displayName ?? account.displayName,
          phoneNumber: health.phoneNumber
            ? normalizeAccountPhone(health.phoneNumber)
            : account.phoneNumber,
        },
      });
      await this.audit.log({
        tenantId,
        actorId: userId,
        action: 'whatsapp_account.verified',
        entityType: 'WhatsappAccount',
        entityId: id,
        metadata: { simulated: health.simulated },
      });
      return {
        status: 'CONNECTED',
        simulated: health.simulated,
        ...(health.displayName ? { displayName: health.displayName } : {}),
        ...(health.phoneNumber ? { phoneNumber: health.phoneNumber } : {}),
        ...(health.qualityRating ? { qualityRating: health.qualityRating } : {}),
        message: health.simulated
          ? 'Simulated verification succeeded. No live Meta credentials were checked.'
          : 'Meta accepted the credentials for this phone number.',
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Verification failed';
      await this.prisma.whatsappAccount.update({
        where: { id },
        data: { status: 'ERROR', lastError: message.slice(0, 1000), lastVerifiedAt: new Date() },
      });
      await this.audit.log({
        tenantId,
        actorId: userId,
        action: 'whatsapp_account.verification_failed',
        entityType: 'WhatsappAccount',
        entityId: id,
      });
      throw new ApiException('WHATSAPP_PROVIDER_ERROR', message, 502);
    }
  }

  async requireAccount(tenantId: string, id: string): Promise<WhatsappAccount> {
    const account = await this.prisma.whatsappAccount.findFirst({
      where: { id, tenantId, deletedAt: null },
    });
    if (!account) throw ApiException.notFound('WhatsApp account not found');
    return account;
  }

  async resolveAccount(tenantId: string, id?: string): Promise<WhatsappAccount> {
    if (id) return this.requireAccount(tenantId, id);
    const account =
      (await this.prisma.whatsappAccount.findFirst({
        where: { tenantId, deletedAt: null, status: { not: 'DISABLED' }, isDefault: true },
      })) ??
      (await this.prisma.whatsappAccount.findFirst({
        where: { tenantId, deletedAt: null, status: { not: 'DISABLED' } },
        orderBy: { createdAt: 'asc' },
      }));
    if (!account) {
      throw new ApiException(
        'WHATSAPP_NOT_CONFIGURED',
        'Connect a WhatsApp Business account before sending messages',
        400,
      );
    }
    return account;
  }

  async requireCredentials(
    account: WhatsappAccount,
  ): Promise<ReturnType<typeof providerCredentials> & object> {
    const credentials = providerCredentials(account, this.encryption, env.META_APP_SECRET);
    if (!credentials) {
      throw new ApiException(
        'WHATSAPP_NOT_CONFIGURED',
        'The WhatsApp account has no access token configured',
        400,
      );
    }
    return credentials as ReturnType<typeof providerCredentials> & object;
  }

  appSecretFor(account: WhatsappAccountRecord): string | null {
    if (account.appSecretEncrypted) {
      return this.encryption.decrypt(account.appSecretEncrypted);
    }
    return env.META_APP_SECRET ?? null;
  }
}

function normalizeAccountPhone(value: string): string {
  const digits = value.replace(/[^\d]/g, '');
  return value.startsWith('+') || digits.length > 10 ? `+${digits}` : value;
}
