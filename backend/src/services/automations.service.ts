import type { SupabaseClient } from '@supabase/supabase-js';
import type { Automation } from '@vikiii/shared';
import { handleDbError } from '../utils/dbError.js';
import { NotFoundError, ValidationError } from '../utils/errors.js';
import { nextCronAt } from '../utils/cron.js';

function mapAutomation(row: Record<string, unknown>): Automation {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
    triggerType: row.trigger_type as Automation['triggerType'],
    cronExpression: (row.cron_expression as string | null) ?? null,
    goalTemplate: row.goal_template as string,
    enabled: Boolean(row.enabled),
    lastRunAt: (row.last_run_at as string | null) ?? null,
    nextRunAt: (row.next_run_at as string | null) ?? null,
    lastStatus: row.last_status as Automation['lastStatus'],
    lastError: (row.last_error as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export async function listAutomations(
  userId: string,
  supabase: SupabaseClient
): Promise<Automation[]> {
  const { data, error } = await supabase
    .from('automations')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) handleDbError(error, 'automation');
  return (data ?? []).map((r) => mapAutomation(r as Record<string, unknown>));
}

export async function createAutomation(
  userId: string,
  supabase: SupabaseClient,
  input: {
    name: string;
    description?: string | null;
    triggerType: Automation['triggerType'];
    cronExpression?: string | null;
    goalTemplate: string;
    enabled: boolean;
  }
): Promise<Automation> {
  const nextRunAt = input.triggerType === 'schedule' && input.enabled
    ? nextCronAt(input.cronExpression ?? '').toISOString()
    : null;
  const { data, error } = await supabase
    .from('automations')
    .insert({
      user_id: userId,
      name: input.name,
      description: input.description ?? null,
      trigger_type: input.triggerType,
      cron_expression: input.cronExpression ?? null,
      goal_template: input.goalTemplate,
      enabled: input.enabled,
      next_run_at: nextRunAt,
    })
    .select('*')
    .single();
  if (error) handleDbError(error, 'automation');
  return mapAutomation(data as Record<string, unknown>);
}

export async function updateAutomation(
  userId: string,
  supabase: SupabaseClient,
  automationId: string,
  input: Partial<{
    name: string;
    description: string | null;
    triggerType: Automation['triggerType'];
    cronExpression: string | null;
    goalTemplate: string;
    enabled: boolean;
  }>
): Promise<Automation> {
  const { data: current, error: currentError } = await supabase
    .from('automations')
    .select('trigger_type, cron_expression, enabled')
    .eq('id', automationId)
    .eq('user_id', userId)
    .maybeSingle();
  if (currentError) handleDbError(currentError, 'automation');
  if (!current) throw new NotFoundError('Automation not found');

  const nextTrigger = input.triggerType ?? current.trigger_type as Automation['triggerType'];
  const nextCron = input.cronExpression !== undefined ? input.cronExpression : current.cron_expression as string | null;
  const nextEnabled = input.enabled ?? Boolean(current.enabled);
  if (nextTrigger === 'schedule' && nextEnabled && !nextCron) {
    throw new ValidationError('Scheduled automations need a valid cron expression in UTC');
  }
  const updates: Record<string, unknown> = {};
  if (input.name !== undefined) updates.name = input.name;
  if (input.description !== undefined) updates.description = input.description;
  if (input.triggerType !== undefined) updates.trigger_type = input.triggerType;
  if (input.cronExpression !== undefined) updates.cron_expression = input.cronExpression;
  if (input.goalTemplate !== undefined) updates.goal_template = input.goalTemplate;
  if (input.enabled !== undefined) updates.enabled = input.enabled;
  if (input.triggerType !== undefined || input.cronExpression !== undefined || input.enabled !== undefined) {
    updates.next_run_at = nextTrigger === 'schedule' && nextEnabled
      ? nextCronAt(nextCron ?? '').toISOString()
      : null;
  }

  const { data, error } = await supabase
    .from('automations')
    .update(updates)
    .eq('id', automationId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();
  if (error) handleDbError(error, 'automation');
  if (!data) throw new NotFoundError('Automation not found');
  return mapAutomation(data as Record<string, unknown>);
}

export async function deleteAutomation(
  userId: string,
  supabase: SupabaseClient,
  automationId: string
): Promise<void> {
  const { error } = await supabase
    .from('automations')
    .delete()
    .eq('id', automationId)
    .eq('user_id', userId);
  if (error) handleDbError(error, 'automation');
}
