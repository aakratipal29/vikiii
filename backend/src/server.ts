import { createApp } from './app.js';
import { env } from './config/env.js';
import { getSupabaseAdminClient } from './config/supabase.js';
import { logger } from './utils/logger.js';
import { startBackgroundWorker } from './workers/backgroundWorker.js';

const app = createApp();

app.listen(env.PORT, () => {
  logger.info('server_started', {
    port: env.PORT,
    environment: env.NODE_ENV,
    frontendOrigin: env.FRONTEND_URL,
  });
});

const adminClient = getSupabaseAdminClient();
if (adminClient) {
  const stopWorker = startBackgroundWorker(adminClient);
  process.once('SIGTERM', stopWorker);
  process.once('SIGINT', stopWorker);
} else {
  logger.warn('background_worker_disabled', { reason: 'Supabase service role is not configured' });
}
