import { z } from 'zod';

if (typeof window !== 'undefined') {
  throw new Error('lib/env must never be imported in client-side code.');
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (url) => url.startsWith('postgres://') || url.startsWith('postgresql://'),
      'DATABASE_URL must be a PostgreSQL connection string'
    )
    .refine(
      (url) => /sslmode=(require|verify-ca|verify-full)/i.test(url),
      'DATABASE_URL must enforce TLS/SSL (sslmode=require or verify-full)'
    ),
  DATABASE_MIGRATION_URL: z
    .string()
    .optional()
    .refine(
      (url) =>
        !url ||
        ((url.startsWith('postgres://') || url.startsWith('postgresql://')) &&
          /sslmode=(require|verify-ca|verify-full)/i.test(url)),
      'DATABASE_MIGRATION_URL must be a TLS-enforced PostgreSQL URL'
    ),
  SESSION_SECRET: z
    .string()
    .min(32, 'SESSION_SECRET must be at least 32 characters'),
  MFA_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, 'MFA_ENCRYPTION_KEY must be 64 hex characters (32 bytes)'),
  APP_TIMEZONE: z.string().min(1).default('Asia/Colombo'),
  IMAGEHUB_PROJECT_ID: z.string().trim().optional(),
  IMAGEHUB_API_KEY: z.string().trim().optional(),
  IMAGEHUB_BASE_URL: z.string().trim().optional(),
});

export type ServerEnv = z.infer<typeof envSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid server environment configuration: ${issues}`);
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}
