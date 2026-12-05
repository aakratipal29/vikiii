import type { Request, Response } from 'express';
import type { HealthCheckData } from '@vikiii/shared';
import { env } from '../config/env.js';
import { isSupabaseAdminConfigured, isSupabaseConfigured } from '../config/supabase.js';
import { sendSuccess } from '../utils/response.js';

export function getHealth(_req: Request, res: Response): void {
  const payload: HealthCheckData = {
    service: 'vikiii-backend',
    version: '0.1.0',
    status: 'ok',
    environment: env.NODE_ENV,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString(),
    integrations: {
      supabaseConfigured: isSupabaseConfigured(),
      geminiConfigured: Boolean(env.GEMINI_API_KEY),
      googleOAuthConfigured: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      webSearchConfigured: Boolean(env.WEB_SEARCH_API_KEY),
      redisConfigured: Boolean(env.REDIS_URL),
      backgroundWorkerConfigured: isSupabaseAdminConfigured(),
    },
  };

  sendSuccess(res, payload);
}
