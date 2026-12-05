import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { syncProvider } from '../services/integrations.service.js';
import { analyzeSourceItem } from '../services/sourceIntelligence.service.js';
import { queueWorkflow, runQueuedWorkflow } from '../services/workflows.service.js';
import { enqueueBackgroundJob, enqueueSourceAnalysis } from '../services/backgroundJobs.service.js';
import { nextCronAt } from '../utils/cron.js';
import { logger } from '../utils/logger.js';

const POLL_MS = 1_000;
const RECONCILE_MS = 15 * 60 * 1_000;
const SCHEDULE_SCAN_MS = 30_000;
const MAX_BATCH = 10;
const RETRY_BASE_MS = 2_000;
const WORKER_ID = `vikiii-${crypto.randomUUID()}`;

interface BackgroundJob {
  id: string;
  user_id: string;
  job_type: 'analyze_source_item' | 'sync_provider' | 'automation_run' | 'reconcile_user';
  payload: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
}

async function processAnalyzeSourceItem(job: BackgroundJob, supabase: SupabaseClient) {
  const sourceItemId = String(job.payload.sourceItemId ?? '');
  if (!sourceItemId) throw new Error('Analyze job is missing its source item ID');
  const { data: source, error } = await supabase.from('source_items')
    .select('id, source_event_id')
    .eq('id', sourceItemId)
    .eq('user_id', job.user_id)
    .maybeSingle();
  if (error) throw error;
  if (!source) return { skipped: true, reason: 'source_item_deleted' };
  const result = await analyzeSourceItem(job.user_id, supabase, sourceItemId);
  if (source.source_event_id) {
    const { error: eventError } = await supabase.from('source_events').update({
      status: 'processed',
      processed_at: new Date().toISOString(),
      error_message: null,
    }).eq('id', source.source_event_id).eq('user_id', job.user_id);
    if (eventError) throw eventError;
  }
  return { sourceItemId, discoveriesCreated: result.discoveriesCreated ?? 0, processingStatus: result.item.processingStatus };
}

async function processAutomation(job: BackgroundJob, supabase: SupabaseClient) {
  const automationId = String(job.payload.automationId ?? '');
  if (!automationId) throw new Error('Automation job is missing its automation ID');
  const { data: automation, error: readError } = await supabase.from('automations')
    .select('id, enabled, goal_template, trigger_type')
    .eq('id', automationId)
    .eq('user_id', job.user_id)
    .maybeSingle();
  if (readError) throw readError;
  if (!automation || !automation.enabled) return { skipped: true, reason: 'automation_missing_or_disabled' };

  const startedAt = new Date().toISOString();
  await supabase.from('automations').update({ last_run_at: startedAt, last_status: 'running', last_error: null })
    .eq('id', automationId).eq('user_id', job.user_id);
  try {
    const workflow = await queueWorkflow(job.user_id, supabase, {
      goal: String(automation.goal_template),
      mode: 'proactive',
      backgroundJobId: job.id,
    });
    if (workflow.status === 'completed') {
      await supabase.from('automations').update({ last_status: 'succeeded', last_error: null })
        .eq('id', automationId).eq('user_id', job.user_id);
      return { workflowExecutionId: workflow.id, status: workflow.status, reused: true };
    }
    if (workflow.status !== 'queued') {
      const message = workflow.errorMessage ?? `Workflow ended with status ${workflow.status}`;
      await supabase.from('automations').update({ last_status: 'failed', last_error: message })
        .eq('id', automationId).eq('user_id', job.user_id);
      return { workflowExecutionId: workflow.id, status: workflow.status, reused: true };
    }
    const completed = await runQueuedWorkflow(job.user_id, supabase, workflow.id);
    const succeeded = completed.status === 'completed';
    await supabase.from('automations').update({
      last_status: succeeded ? 'succeeded' : 'failed',
      last_error: completed.errorMessage,
    }).eq('id', automationId).eq('user_id', job.user_id);
    return { workflowExecutionId: completed.id, status: completed.status };
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : 'Automation workflow failed';
    await supabase.from('automations').update({ last_status: 'failed', last_error: message })
      .eq('id', automationId).eq('user_id', job.user_id);
    throw error;
  }
}

async function processReconciliation(job: BackgroundJob, supabase: SupabaseClient) {
  const bucket = String(job.payload.bucket ?? Math.floor(Date.now() / RECONCILE_MS));
  const { data: accounts, error: accountsError } = await supabase.from('connected_accounts')
    .select('provider, status')
    .eq('user_id', job.user_id)
    .in('provider', ['gmail', 'google_calendar'])
    .in('status', ['connected', 'test_mode']);
  if (accountsError) throw accountsError;
  for (const account of accounts ?? []) {
    await enqueueBackgroundJob(
      supabase,
      job.user_id,
      'sync_provider',
      `reconcile-sync:${account.provider}:${bucket}`,
      { provider: account.provider, reconciliationBucket: bucket }
    );
  }

  const { data: sources, error: sourcesError } = await supabase.from('source_items')
    .select('id, updated_at')
    .eq('user_id', job.user_id)
    .in('processing_status', ['pending', 'extracted'])
    .limit(100);
  if (sourcesError) throw sourcesError;
  for (const source of sources ?? []) {
    await enqueueSourceAnalysis(supabase, job.user_id, String(source.id), String(source.updated_at));
  }
  return { providersQueued: accounts?.length ?? 0, sourcesQueued: sources?.length ?? 0 };
}

async function processJob(job: BackgroundJob, supabase: SupabaseClient): Promise<Record<string, unknown>> {
  if (job.job_type === 'analyze_source_item') return processAnalyzeSourceItem(job, supabase);
  if (job.job_type === 'automation_run') return processAutomation(job, supabase);
  if (job.job_type === 'reconcile_user') return processReconciliation(job, supabase);
  if (job.job_type === 'sync_provider') {
    const provider = String(job.payload.provider);
    if (provider !== 'gmail' && provider !== 'google_calendar') throw new Error('Unsupported sync provider');
    return syncProvider(job.user_id, supabase, provider);
  }
  throw new Error(`Unsupported background job type: ${job.job_type}`);
}

async function finishJob(
  job: BackgroundJob,
  supabase: SupabaseClient,
  result?: Record<string, unknown>,
  failure?: unknown
) {
  if (!failure) {
    const { error } = await supabase.from('background_jobs').update({
      status: 'succeeded',
      result_payload: result ?? {},
      locked_at: null,
      worker_id: null,
      last_error: null,
      finished_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq('id', job.id);
    if (error) throw error;
    logger.info('background_job_succeeded', { jobId: job.id, jobType: job.job_type, attempts: job.attempts });
    return;
  }

  const message = failure instanceof Error ? failure.message.slice(0, 1000) : 'Unknown background job error';
  const dead = job.attempts >= job.max_attempts;
  const backoffMs = Math.min(60 * 60 * 1_000, RETRY_BASE_MS * 2 ** Math.max(0, job.attempts - 1));
  const { error } = await supabase.from('background_jobs').update({
    status: dead ? 'dead' : 'queued',
    run_at: dead ? new Date().toISOString() : new Date(Date.now() + backoffMs).toISOString(),
    locked_at: null,
    worker_id: null,
    last_error: message,
    finished_at: dead ? new Date().toISOString() : null,
    updated_at: new Date().toISOString(),
  }).eq('id', job.id);
  if (error) throw error;
  logger.error('background_job_failed', { jobId: job.id, jobType: job.job_type, attempts: job.attempts, dead, error: message });
}

async function claimJobs(supabase: SupabaseClient) {
  const { data, error } = await supabase.rpc('claim_background_jobs', {
    p_worker_id: WORKER_ID,
    p_batch_size: MAX_BATCH,
  });
  if (error) throw error;
  return (data ?? []) as BackgroundJob[];
}

async function scanSchedules(supabase: SupabaseClient) {
  const now = new Date();
  const { data, error } = await supabase.from('automations')
    .select('id, user_id, cron_expression, next_run_at')
    .eq('enabled', true)
    .eq('trigger_type', 'schedule')
    .not('next_run_at', 'is', null)
    .lte('next_run_at', now.toISOString())
    .limit(100);
  if (error) throw error;
  for (const automation of data ?? []) {
    const dueAt = String(automation.next_run_at);
    let nextRunAt: string;
    try {
      nextRunAt = nextCronAt(String(automation.cron_expression), new Date(dueAt)).toISOString();
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 500) : 'Invalid schedule';
      await supabase.from('automations').update({ last_status: 'failed', last_error: message, next_run_at: null })
        .eq('id', automation.id).eq('user_id', automation.user_id).eq('next_run_at', dueAt);
      continue;
    }
    await enqueueBackgroundJob(
      supabase,
      String(automation.user_id),
      'automation_run',
      `schedule:${automation.id}:${dueAt}`,
      { automationId: automation.id, scheduledAt: dueAt },
      new Date(dueAt)
    );
    const { error: updateError } = await supabase.from('automations').update({ next_run_at: nextRunAt })
      .eq('id', automation.id).eq('user_id', automation.user_id).eq('next_run_at', dueAt);
    if (updateError) throw updateError;
  }
}

async function enqueueReconciliation(supabase: SupabaseClient) {
  const bucket = Math.floor(Date.now() / RECONCILE_MS);
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabase.from('profiles').select('id').range(from, from + pageSize - 1);
    if (error) throw error;
    for (const profile of data ?? []) {
      await enqueueBackgroundJob(supabase, String(profile.id), 'reconcile_user', `reconcile:${bucket}`, { bucket });
    }
    if (!data || data.length < pageSize) break;
  }
}

export function startBackgroundWorker(supabase: SupabaseClient): () => void {
  let working = false;
  let queueReady = false;
  let nextQueueProbe = 0;
  let warnedQueueUnavailable = false;
  let lastScheduleScan = 0;
  let lastReconcile = 0;
  const tick = async () => {
    if (working) return;
    working = true;
    try {
      const now = Date.now();
      if (!queueReady) {
        if (now < nextQueueProbe) return;
        const { error: queueError } = await supabase.from('background_jobs').select('id').limit(1);
        if (queueError) {
          nextQueueProbe = now + 60_000;
          if (!warnedQueueUnavailable) {
            logger.warn('background_worker_waiting_for_migration', {
              message: 'Apply migration 003_background_jobs.sql before background jobs can run.',
            });
            warnedQueueUnavailable = true;
          }
          return;
        }
        queueReady = true;
        logger.info('background_worker_queue_ready', { workerId: WORKER_ID });
      }
      if (now - lastScheduleScan >= SCHEDULE_SCAN_MS) {
        await scanSchedules(supabase);
        lastScheduleScan = now;
      }
      if (now - lastReconcile >= RECONCILE_MS) {
        await enqueueReconciliation(supabase);
        lastReconcile = now;
      }
      const jobs = await claimJobs(supabase);
      for (const job of jobs) {
        try {
          const result = await processJob(job, supabase);
          await finishJob(job, supabase, result);
        } catch (error) {
          await finishJob(job, supabase, undefined, error);
        }
      }
    } catch (error) {
      logger.error('background_worker_tick_failed', {
        error: error instanceof Error ? error.message : 'Unknown worker error',
      });
    } finally {
      working = false;
    }
  };
  const timer = setInterval(() => void tick(), POLL_MS);
  timer.unref();
  void tick();
  logger.info('background_worker_started', { workerId: WORKER_ID, pollMs: POLL_MS });
  return () => {
    clearInterval(timer);
    logger.info('background_worker_stopped', { workerId: WORKER_ID });
  };
}
