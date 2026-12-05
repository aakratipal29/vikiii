import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { frontendEnv } from './env';

let browserClient: SupabaseClient | null = null;

export function isSupabaseClientConfigured(): boolean {
  return Boolean(frontendEnv.VITE_SUPABASE_URL && frontendEnv.VITE_SUPABASE_ANON_KEY);
}

export function getSupabaseBrowserClient(): SupabaseClient | null {
  if (!isSupabaseClientConfigured()) {
    return null;
  }

  if (!browserClient) {
    browserClient = createClient(
      frontendEnv.VITE_SUPABASE_URL,
      frontendEnv.VITE_SUPABASE_ANON_KEY
    );
  }

  return browserClient;
}
