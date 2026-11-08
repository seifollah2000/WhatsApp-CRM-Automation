import { config as loadDotenv } from 'dotenv';
import { z } from 'zod';

// Support both `apps/api/.env` (when the API is started directly) and a
// repository-root `.env` (used by Docker Compose and the documented workflow).
loadDotenv({ path: ['.env', '../../.env'], quiet: true });

const booleanFromString = (defaultValue: boolean) =>
  z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((value) => {
      if (value === undefined) return defaultValue;
      return value === 'true' || value === '1';
    });

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value === '' ? undefined : value));

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_PREFIX: z.string().trim().default('api/v1'),
    APP_NAME: z.string().trim().default('WA CRM'),
    APP_URL: z.string().url().default('http://localhost:3000'),
    API_URL: z.string().url().default('http://localhost:4000'),
    CORS_ORIGINS: z.string().default('http://localhost:3000'),
    TRUST_PROXY: booleanFromString(false),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
    QUEUE_DRIVER: z.enum(['bullmq', 'inline']).default('bullmq'),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_ACCESS_TTL: z.coerce.number().int().min(60).max(86400).default(900),
    JWT_REFRESH_TTL: z.coerce.number().int().min(3600).max(31536000).default(2592000),
    ENCRYPTION_KEY: z.string().min(32, 'ENCRYPTION_KEY must encode exactly 32 bytes'),

    COOKIE_SECURE: booleanFromString(false),
    COOKIE_DOMAIN: optionalString,
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    ALLOW_REGISTRATION: booleanFromString(true),
    ALLOW_DEV_ENDPOINTS: booleanFromString(false),
    DEMO_MODE: booleanFromString(false),

    MAIL_DRIVER: z.enum(['smtp', 'log']).default('log'),
    MAIL_FROM: z.string().default('WA CRM <no-reply@localhost>'),
    SMTP_HOST: optionalString,
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    SMTP_SECURE: booleanFromString(false),
    SMTP_USER: optionalString,
    SMTP_PASSWORD: optionalString,

    WHATSAPP_PROVIDER: z.enum(['meta', 'mock']).default('meta'),
    META_APP_SECRET: optionalString,
    META_API_VERSION: z
      .string()
      .regex(/^v\d{1,2}\.\d$/)
      .default('v21.0'),

    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    UPLOAD_DIR: z.string().default('./uploads'),
    MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(100).default(16),
    S3_ENDPOINT: optionalString,
    S3_REGION: z.string().default('us-east-1'),
    S3_BUCKET: optionalString,
    S3_ACCESS_KEY_ID: optionalString,
    S3_SECRET_ACCESS_KEY: optionalString,
    S3_PUBLIC_URL: optionalString,
    S3_FORCE_PATH_STYLE: booleanFromString(true),

    LICENSE_KEY: optionalString,
    LICENSE_HOLDER: optionalString,

    RATE_LIMIT_DEFAULT_POINTS: z.coerce.number().int().min(10).max(100000).default(240),
    RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().min(1).max(3600).default(60),
    MESSAGES_PER_MINUTE_DEFAULT: z.coerce.number().int().min(1).max(10000).default(60),
    WEBHOOK_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
    DATA_RETENTION_DAYS: z.coerce.number().int().min(30).max(3650).default(365),

    SEED_DEMO_EMAIL: z.string().default('owner@demo.local'),
    SEED_DEMO_PASSWORD: optionalString,
  })
  .superRefine((value, ctx) => {
    let keyBytes: Buffer | null = null;
    try {
      keyBytes = /^[0-9a-fA-F]{64}$/.test(value.ENCRYPTION_KEY)
        ? Buffer.from(value.ENCRYPTION_KEY, 'hex')
        : Buffer.from(value.ENCRYPTION_KEY, 'base64');
    } catch {
      keyBytes = null;
    }
    if (!keyBytes || keyBytes.length !== 32) {
      ctx.addIssue({
        code: 'custom',
        path: ['ENCRYPTION_KEY'],
        message: 'ENCRYPTION_KEY must be a 32-byte key encoded as base64 or 64 hex characters',
      });
    }

    if (value.CORS_ORIGINS.split(',').some((origin) => origin.trim() === '*')) {
      ctx.addIssue({
        code: 'custom',
        path: ['CORS_ORIGINS'],
        message:
          'CORS_ORIGINS must be an explicit allowlist; "*" is not permitted with credentials',
      });
    }

    if (value.NODE_ENV === 'production') {
      if (value.QUEUE_DRIVER === 'inline') {
        ctx.addIssue({
          code: 'custom',
          path: ['QUEUE_DRIVER'],
          message: 'inline queue driver is not allowed in production',
        });
      }
      if (value.MAIL_DRIVER === 'log') {
        ctx.addIssue({
          code: 'custom',
          path: ['MAIL_DRIVER'],
          message: 'Configure SMTP mail delivery in production',
        });
      }
      if (!value.COOKIE_SECURE) {
        ctx.addIssue({
          code: 'custom',
          path: ['COOKIE_SECURE'],
          message: 'Secure cookies are required in production',
        });
      }
      if (value.ALLOW_DEV_ENDPOINTS) {
        ctx.addIssue({
          code: 'custom',
          path: ['ALLOW_DEV_ENDPOINTS'],
          message: 'Development endpoints cannot be enabled in production',
        });
      }
      if (value.WHATSAPP_PROVIDER === 'mock') {
        ctx.addIssue({
          code: 'custom',
          path: ['WHATSAPP_PROVIDER'],
          message: 'The mock WhatsApp provider is not allowed in production',
        });
      }
      for (const secretName of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
        if (value[secretName].includes('change-me')) {
          ctx.addIssue({
            code: 'custom',
            path: [secretName],
            message: `${secretName} still contains the example placeholder`,
          });
        }
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const result = envSchema.safeParse(process.env);
  if (!result.success) {
    const issues = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    console.error(`Invalid environment configuration:\n${issues}`);
    throw new Error('Environment validation failed');
  }
  return result.data;
}

export const env: Env = loadEnv();

export const corsOrigins = env.CORS_ORIGINS.split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

export const isProduction = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
