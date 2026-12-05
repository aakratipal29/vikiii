import dotenv from 'dotenv';
import path from 'node:path';
import { z } from 'zod';

// Load root .env if present (safe no-op if absent)
dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

const optionalUrl = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v === '' ? undefined : v))
  .refine((v) => !v || z.string().url().safeParse(v).success, {
    message: 'Must be a valid URL when provided',
  });

const optionalNonEmpty = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v === '' ? undefined : v));

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  FRONTEND_URL: z.string().url().default('http://localhost:5173'),
  BACKEND_URL: z.string().url().default('http://localhost:5000'),

  SUPABASE_URL: optionalUrl,
  SUPABASE_ANON_KEY: optionalNonEmpty,
  SUPABASE_SERVICE_ROLE_KEY: optionalNonEmpty,
  SUPABASE_JWT_SECRET: optionalNonEmpty,

  TOKEN_ENCRYPTION_KEY: optionalNonEmpty,
  GEMINI_API_KEY: optionalNonEmpty,
  GEMINI_MODEL: optionalNonEmpty.transform((v) => v ?? 'gemini-3.8-flash'),

  GOOGLE_CLIENT_ID: optionalNonEmpty,
  GOOGLE_CLIENT_SECRET: optionalNonEmpty,
  GOOGLE_REDIRECT_URI: optionalUrl,
  GMAIL_PUBSUB_TOPIC: optionalNonEmpty,

  WEB_SEARCH_API_KEY: optionalNonEmpty,
  REDIS_URL: optionalNonEmpty,
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const formatted = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }
  return parsed.data;
}

export const env = loadEnv();
