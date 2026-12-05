import dotenv from 'dotenv';
import { access } from 'node:fs/promises';
import path from 'node:path';

dotenv.config({ path: '.env' });
dotenv.config({ path: path.join('frontend', '.env.local') });

const required = [
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
  'TOKEN_ENCRYPTION_KEY',
  'FRONTEND_URL',
  'VITE_API_BASE_URL',
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
];
const missing = required.filter((key) => !process.env[key]?.trim() || /your-|replace-with/i.test(process.env[key] ?? ''));
const checks = [
  ['TOKEN_ENCRYPTION_KEY', /^[0-9a-fA-F]{64}$/.test(process.env.TOKEN_ENCRYPTION_KEY ?? '')],
  ['FRONTEND_URL', Boolean(process.env.FRONTEND_URL && !/localhost|127\.0\.0\.1/i.test(process.env.FRONTEND_URL))],
  ['VITE_API_BASE_URL', Boolean(process.env.VITE_API_BASE_URL && /^https:\/\//i.test(process.env.VITE_API_BASE_URL))],
];
const invalid = checks.filter(([key, valid]) => process.env[key] && !valid).map(([key]) => key);
const migrations = ['001_initial_schema.sql', '002_rls_and_storage.sql', '003_background_jobs.sql', '004_timeline_analytics.sql', '005_public_role_grants.sql'];
const missingMigrations = [];
for (const migration of migrations) {
  try { await access(path.join('backend', 'supabase', 'migrations', migration)); }
  catch { missingMigrations.push(migration); }
}

if (missing.length) console.error(`Missing or placeholder production variables: ${missing.join(', ')}`);
if (invalid.length) console.error(`Invalid production configuration: ${invalid.join(', ')}`);
if (missingMigrations.length) console.error(`Missing migration files: ${missingMigrations.join(', ')}`);
if (!missing.length && !invalid.length && !missingMigrations.length) {
  console.log('Required production configuration and migration files are present.');
}
console.log('Confirm migrations 001–005 have been applied to the target Supabase project; this local check cannot inspect remote migration state.');
console.log('Optional integrations: Google OAuth requires GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REDIRECT_URI; web search can use WEB_SEARCH_API_KEY.');
if (missing.length || invalid.length || missingMigrations.length) process.exitCode = 1;
