import type { SupabaseClient } from '@supabase/supabase-js';
import type { Discovery, Task } from '@vikiii/shared';
import { handleDbError } from '../utils/dbError.js';
import { NotFoundError } from '../utils/errors.js';

function mapDiscovery(row: Record<string, unknown>): Discovery {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    sourceItemId: (row.source_item_id as string | null) ?? null,
    workflowExecutionId: (row.workflow_execution_id as string | null) ?? null,
    title: row.title as string,
    description: row.description as string,
    discoveryType: row.discovery_type as Discovery['discoveryType'],
    epistemicLabel: row.epistemic_label as Discovery['epistemicLabel'],
    sourceReference: row.source_reference as string,
    evidenceExcerpt: row.evidence_excerpt as string,
    deadlineAt: (row.deadline_at as string | null) ?? null,
    priority: row.priority as Discovery['priority'],
    confidence: Number(row.confidence),
    suggestedAction: row.suggested_action as string,
    requiresApproval: Boolean(row.requires_approval),
    status: row.status as Discovery['status'],
    discoveredAt: row.discovered_at as string,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export async function listDiscoveries(
  userId: string,
  supabase: SupabaseClient,
  status?: string
): Promise<Discovery[]> {
  let query = supabase
    .from('discoveries')
    .select('*')
    .eq('user_id', userId)
    .order('discovered_at', { ascending: false });

  if (status) query = query.eq('status', status);

  const { data, error } = await query;
  if (error) handleDbError(error, 'discovery');
  return (data ?? []).map((r) => mapDiscovery(r as Record<string, unknown>));
}

export async function updateDiscovery(
  userId: string,
  supabase: SupabaseClient,
  discoveryId: string,
  input: Partial<{
    status: Discovery['status'];
    title: string;
    priority: Discovery['priority'];
    suggestedAction: string;
  }>
): Promise<Discovery> {
  const updates: Record<string, unknown> = {};
  if (input.status !== undefined) updates.status = input.status;
  if (input.title !== undefined) updates.title = input.title;
  if (input.priority !== undefined) updates.priority = input.priority;
  if (input.suggestedAction !== undefined) updates.suggested_action = input.suggestedAction;

  const { data, error } = await supabase
    .from('discoveries')
    .update(updates)
    .eq('id', discoveryId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();

  if (error) handleDbError(error, 'discovery');
  if (!data) throw new NotFoundError('Discovery not found');
  return mapDiscovery(data as Record<string, unknown>);
}

export async function convertDiscoveryToTask(
  userId: string,
  supabase: SupabaseClient,
  discoveryId: string
): Promise<{ discovery: Discovery; task: Task }> {
  const { data: discRow, error: fetchError } = await supabase
    .from('discoveries')
    .select('*')
    .eq('id', discoveryId)
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchError) handleDbError(fetchError, 'discovery');
  if (!discRow) throw new NotFoundError('Discovery not found');

  const d = discRow as Record<string, unknown>;

  const { data: taskRow, error: taskError } = await supabase
    .from('tasks')
    .insert({
      user_id: userId,
      discovery_id: discoveryId,
      source_item_id: d.source_item_id ?? null,
      title: d.title,
      description: `${d.description}\n\nSuggested next action: ${d.suggested_action}`,
      priority: d.priority,
      due_at: d.deadline_at ?? null,
      status: 'todo',
      origin: 'ai_discovered',
      evidence_summary: `${d.source_reference}: "${d.evidence_excerpt}"`,
    })
    .select('*')
    .single();

  if (taskError) handleDbError(taskError, 'task');

  const updatedDiscovery = await updateDiscovery(userId, supabase, discoveryId, {
    status: 'converted_to_task',
  });

  const tr = taskRow as Record<string, unknown>;
  const task: Task = {
    id: tr.id as string,
    userId: tr.user_id as string,
    projectId: (tr.project_id as string | null) ?? null,
    discoveryId: (tr.discovery_id as string | null) ?? null,
    sourceItemId: (tr.source_item_id as string | null) ?? null,
    title: tr.title as string,
    description: (tr.description as string | null) ?? null,
    status: tr.status as Task['status'],
    priority: tr.priority as Task['priority'],
    dueAt: (tr.due_at as string | null) ?? null,
    reminderAt: (tr.reminder_at as string | null) ?? null,
    origin: tr.origin as Task['origin'],
    evidenceSummary: (tr.evidence_summary as string | null) ?? null,
    completedAt: (tr.completed_at as string | null) ?? null,
    createdAt: tr.created_at as string,
    updatedAt: tr.updated_at as string,
  };

  return { discovery: updatedDiscovery, task };
}
