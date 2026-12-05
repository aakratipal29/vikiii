import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthUser } from '@vikiii/shared';

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
      accessToken?: string;
      supabase?: SupabaseClient;
    }
  }
}

export {};
