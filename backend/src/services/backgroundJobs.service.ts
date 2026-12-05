import type { SupabaseClient } from '@supabase/supabase-js';
import { handleDbError } from '../utils/dbError.js';
import type { Automation } from '@vikiii/shared';

export type BackgroundJobType = 'analyze_source_item' | 'sync_provider' | 'automation_run' | 'reconcile_user';

export async function enqueueBackgroundJob(
  supabase: SupabaseClient,
  userId: string,
  jobType: BackgroundJobType,
  dedupeKey: string,
  payload: Record<string, unknown>,
  runAt = new Date()
): Promise<void> {
  const { error } = await supabase.from('background_jobs').insert({
    user_id: userId,
    job_type: jobType,
    dedupe_key: dedupeKey.slice(0, 240),
    payload,
    run_at: runAt.toISOString(),
    status: 'queued',
    max_attempts: 5,
  });
  if (error?.code === '23505') return;
  if (error) handleDbError(error, 'background_job');
}

export async function enqueueSourceAnalysis(
  supabase: SupabaseClient,
  userId: string,
  sourceItemId: string,
  revision: string
): Promise<void> {
  await enqueueBackgroundJob(
    supabase,
    userId,
    'analyze_source_item',
    `analyze:${sourceItemId}:${revision}`,
    { sourceItemId }
  );
}

export async function enqueueAutomationEvents(
  supabase: SupabaseClient,
  userId: string,
  triggerType: Automation['triggerType'],
  eventKey: string
): Promise<number> {
  const { data, error } = await supabase
    .from('automations')
    .select('id, goal_template')
    .eq('user_id', userId)
    .eq('enabled', true)
    .eq('trigger_type', triggerType);
  if (error) handleDbError(error, 'automation');
  const automations = data ?? [];
  for (const automation of automations) {
    await enqueueBackgroundJob(
      supabase,
      userId,
      'automation_run',
      `event:${automation.id}:${eventKey}`,
      { automationId: automation.id, eventKey }
    );
  }
  return automations.length;
}
