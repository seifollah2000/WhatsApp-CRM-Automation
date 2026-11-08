import { Prisma } from '@prisma/client';
import type { ContactDto, ContactTagDto } from '@wa-crm/shared-types';

export type ContactWithTags = Prisma.ContactGetPayload<{
  include: { tags: { include: { tag: true } } };
}>;

export function toContactTag(tag: { id: string; name: string; color: string }): ContactTagDto {
  return { id: tag.id, name: tag.name, color: tag.color };
}

export function toContactDto(contact: ContactWithTags): ContactDto {
  return {
    id: contact.id,
    name: contact.name,
    phone: contact.phone,
    email: contact.email,
    company: contact.company,
    notes: contact.notes,
    source: contact.source,
    consentStatus: contact.consentStatus,
    consentAt: contact.consentAt?.toISOString() ?? null,
    consentSource: contact.consentSource,
    customFields: (contact.customFields ?? {}) as ContactDto['customFields'],
    tags: contact.tags.map((entry) => toContactTag(entry.tag)),
    archivedAt: contact.archivedAt?.toISOString() ?? null,
    lastContactedAt: contact.lastContactedAt?.toISOString() ?? null,
    createdAt: contact.createdAt.toISOString(),
    updatedAt: contact.updatedAt.toISOString(),
  };
}

/** Human-readable label used in CSV export. */
export function contactCsvRow(contact: ContactWithTags): string[] {
  return [
    contact.name,
    contact.phone,
    contact.email ?? '',
    contact.company ?? '',
    contact.tags.map((entry) => entry.tag.name).join('|'),
    contact.consentStatus,
    contact.source ?? '',
    contact.notes ?? '',
    contact.createdAt.toISOString(),
  ];
}

export const CONTACT_CSV_HEADERS = [
  'name',
  'phone',
  'email',
  'company',
  'tags',
  'consentStatus',
  'source',
  'notes',
  'createdAt',
];
