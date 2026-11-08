import { Injectable } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { contactImportRowSchema, type ContactImportRow } from '@wa-crm/validation';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { ApiException } from '../../common/errors/api.exception';
import { normalizePhone } from '../../common/utils/phone';
import { AuditService } from '../audit/audit.service';
import { TagsService } from './tags.service';
import { TenantSettingsService } from '../settings/tenant-settings.service';

export interface UploadedCsvFile {
  buffer: Buffer;
  originalname: string;
  mimetype: string;
  size: number;
}

export interface ImportRowReport {
  row: number;
  name: string | null;
  phone: string | null;
  status: 'VALID' | 'INVALID' | 'DUPLICATE_FILE' | 'DUPLICATE_EXISTING';
  errors: string[];
}

export interface ImportPreview {
  summary: {
    total: number;
    valid: number;
    invalid: number;
    duplicates: number;
  };
  rows: ImportRowReport[];
}

const MAX_CSV_BYTES = 5 * 1024 * 1024;
const MAX_ROWS = 5000;

@Injectable()
export class ContactImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tags: TagsService,
    private readonly settings: TenantSettingsService,
    private readonly audit: AuditService,
  ) {}

  async preview(tenantId: string, file: UploadedCsvFile): Promise<ImportPreview> {
    const rows = this.parseRows(file);
    const reports = await this.analyze(tenantId, rows);
    return {
      summary: {
        total: reports.length,
        valid: reports.filter((row) => row.status === 'VALID').length,
        invalid: reports.filter((row) => row.status === 'INVALID').length,
        duplicates: reports.filter(
          (row) => row.status === 'DUPLICATE_FILE' || row.status === 'DUPLICATE_EXISTING',
        ).length,
      },
      rows: reports.slice(0, 500),
    };
  }

  async commit(
    tenantId: string,
    userId: string,
    file: UploadedCsvFile,
  ): Promise<{
    created: number;
    skipped: number;
    invalid: number;
    errors: Array<{ row: number; message: string }>;
  }> {
    const rows = this.parseRows(file);
    const settings = await this.settings.get(tenantId);
    const reports = await this.analyze(tenantId, rows, settings.allowDuplicatePhones);

    const validRows = reports.filter((report) => report.status === 'VALID');
    const allTagNames = [...new Set(validRows.flatMap((report) => report.values.tags ?? []))];
    const tagIds =
      allTagNames.length > 0 ? await this.tags.resolveNames(tenantId, allTagNames) : [];
    const tagIdByName = new Map(allTagNames.map((name, index) => [name, tagIds[index]]));

    let created = 0;
    const errors: Array<{ row: number; message: string }> = [];
    const batchSize = 50;

    for (let offset = 0; offset < validRows.length; offset += batchSize) {
      const batch = validRows.slice(offset, offset + batchSize);
      await this.prisma.$transaction(
        batch.map((report) => {
          const values = report.values;
          const consentStatus = values.consentStatus ?? settings.defaultConsentStatus;
          return this.prisma.contact.create({
            data: {
              tenantId,
              name: values.name,
              phone: values.phone,
              email: values.email || null,
              company: values.company || null,
              notes: values.notes || null,
              source: values.source || 'csv_import',
              consentStatus,
              consentAt: consentStatus !== 'UNKNOWN' ? new Date() : null,
              consentSource: consentStatus !== 'UNKNOWN' ? 'csv_import' : null,
              createdById: userId,
              tags: {
                create: (values.tags ?? [])
                  .map((name) => tagIdByName.get(name))
                  .filter((tagId): tagId is string => Boolean(tagId))
                  .map((tagId) => ({ tenantId, tagId })),
              },
            },
          });
        }),
      );
      created += batch.length;
    }

    const optOutRows = validRows.filter(
      (report) => (report.values.consentStatus ?? settings.defaultConsentStatus) === 'OPTED_OUT',
    );
    for (const report of optOutRows) {
      await this.prisma.suppressionEntry.upsert({
        where: { tenantId_phone: { tenantId, phone: report.values.phone } },
        create: {
          tenantId,
          phone: report.values.phone,
          reason: 'CONTACT_OPT_OUT',
          source: 'csv_import',
        },
        update: { reason: 'CONTACT_OPT_OUT' },
      });
    }

    for (const report of reports) {
      if (report.status === 'INVALID') {
        errors.push({ row: report.row, message: report.errors.join('; ') });
      }
    }

    const skipped = reports.length - created;
    await this.audit.log({
      tenantId,
      actorId: userId,
      action: 'contact.imported',
      entityType: 'Contact',
      metadata: { created, skipped, invalid: errors.length, filename: file.originalname },
    });

    return {
      created,
      skipped,
      invalid: errors.length,
      errors: errors.slice(0, 200),
    };
  }

  private parseRows(file: UploadedCsvFile): Array<Record<string, string>> {
    if (file.size > MAX_CSV_BYTES) {
      throw new ApiException('PAYLOAD_TOO_LARGE', 'CSV file must be 5 MB or smaller', 413);
    }
    const allowedMime = [
      'text/csv',
      'text/plain',
      'application/csv',
      'application/vnd.ms-excel',
      'application/octet-stream',
    ];
    if (!allowedMime.includes(file.mimetype)) {
      throw new ApiException('UNSUPPORTED_MEDIA_TYPE', 'Upload a CSV file', 415);
    }
    if (!file.originalname.toLowerCase().endsWith('.csv')) {
      throw new ApiException('UNSUPPORTED_MEDIA_TYPE', 'File extension must be .csv', 415);
    }

    let records: unknown;
    try {
      records = parse(file.buffer, {
        columns: (header: string[]) => header.map((column) => column.trim().toLowerCase()),
        skip_empty_lines: true,
        trim: true,
        bom: true,
        relax_column_count: true,
      });
    } catch (error) {
      throw new ApiException(
        'VALIDATION_ERROR',
        `Could not parse CSV: ${(error as Error).message}`,
        422,
      );
    }
    if (!Array.isArray(records) || records.length === 0) {
      throw new ApiException('VALIDATION_ERROR', 'CSV file has no data rows', 422);
    }
    if (records.length > MAX_ROWS) {
      throw new ApiException(
        'VALIDATION_ERROR',
        `A single import is limited to ${MAX_ROWS} rows`,
        422,
      );
    }
    return records as Array<Record<string, string>>;
  }

  private async analyze(
    tenantId: string,
    records: Array<Record<string, string>>,
    allowDuplicates = false,
  ): Promise<
    Array<ImportRowReport & { values: ContactImportRow & { phone: string; name: string } }>
  > {
    const raw = records.map((record, index) => {
      const name = (record.name ?? record.full_name ?? record['full name'] ?? '').trim();
      const phoneInput = (record.phone ?? record.phone_number ?? record.mobile ?? '').trim();
      const phone = phoneInput ? normalizePhone(phoneInput) : '';
      const email = (record.email ?? '').trim().toLowerCase();
      const tags = (record.tags ?? '')
        .split(/[|;]/)
        .map((tag) => tag.trim())
        .filter(Boolean);
      const consent = (record.consentstatus ?? record.consent_status ?? record.consent ?? '')
        .trim()
        .toUpperCase();
      const consentStatus =
        {
          OPTED_IN: 'OPTED_IN',
          YES: 'OPTED_IN',
          TRUE: 'OPTED_IN',
          '1': 'OPTED_IN',
          OPTED_OUT: 'OPTED_OUT',
          NO: 'OPTED_OUT',
          FALSE: 'OPTED_OUT',
          '0': 'OPTED_OUT',
          UNKNOWN: 'UNKNOWN',
        }[consent] ?? undefined;

      const parsed = contactImportRowSchema.safeParse({
        name,
        phone,
        email: email || undefined,
        company: (record.company ?? '').trim() || undefined,
        notes: (record.notes ?? '').trim() || undefined,
        source: (record.source ?? '').trim() || undefined,
        tags: tags.length > 0 ? tags : undefined,
        consentStatus,
      });
      return { row: index + 2, name, phone, parsed };
    });

    const phones = raw.map((row) => row.phone).filter(Boolean);
    const existing = allowDuplicates
      ? []
      : await this.prisma.contact.findMany({
          where: { tenantId, phone: { in: phones }, deletedAt: null },
          select: { phone: true },
        });
    const existingPhones = new Set(existing.map((contact) => contact.phone));
    const seen = new Set<string>();

    return raw.map((row) => {
      const errors = row.parsed.success
        ? []
        : row.parsed.error.issues.map(
            (issue) => `${issue.path.join('.') || 'row'}: ${issue.message}`,
          );
      let status: ImportRowReport['status'] = 'VALID';
      if (!row.parsed.success) {
        status = 'INVALID';
      } else if (!allowDuplicates && seen.has(row.phone)) {
        status = 'DUPLICATE_FILE';
        errors.push('Duplicate phone number within the CSV file');
      } else if (!allowDuplicates && existingPhones.has(row.phone)) {
        status = 'DUPLICATE_EXISTING';
        errors.push('A contact with this phone number already exists');
      }
      if (row.parsed.success) seen.add(row.phone);
      const values = row.parsed.success
        ? row.parsed.data
        : { name: row.name, phone: row.phone, tags: [] };
      return {
        row: row.row,
        name: row.name || null,
        phone: row.phone || null,
        status,
        errors,
        values: { ...values, name: values.name || row.name, phone: values.phone || row.phone },
      };
    });
  }
}
