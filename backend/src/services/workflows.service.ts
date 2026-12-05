import type { SupabaseClient } from '@supabase/supabase-js';
import type { WorkflowExecutionSummary, WorkflowStepEvent } from '@vikiii/shared';
import { handleDbError } from '../utils/dbError.js';
import { NotFoundError } from '../utils/errors.js';
import { claimQueuedWorkflow, runWorkflowGraph } from '../workflows/orchestrator.graph.js';

function mapWorkflow(row: Record<string, unknown>): WorkflowExecutionSummary {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    mode: row.mode as WorkflowExecutionSummary['mode'],
    goal: row.goal as string,
    status: row.status as WorkflowExecutionSummary['status'],
    plan: (row.plan as WorkflowExecutionSummary['plan']) ?? [],
    finalReport: (row.final_report as Record<string, unknown> | null) ?? null,
    errorMessage: (row.error_message as string | null) ?? null,
    stepCount: Number(row.step_count ?? 0),
    maxSteps: Number(row.max_steps ?? 25),
    startedAt: (row.started_at as string | null) ?? null,
    completedAt: (row.completed_at as string | null) ?? null,
    createdAt: row.created_at as string,
  };
}

function mapStep(row: Record<string, unknown>): WorkflowStepEvent {
  return {
    id: row.id as string,
    workflowExecutionId: row.workflow_execution_id as string,
    stepIndex: Number(row.step_index),
    eventType: row.event_type as string,
    agentName: row.agent_name as WorkflowStepEvent['agentName'],
    status: row.status as WorkflowStepEvent['status'],
    actionSummary: row.action_summary as string,
    toolName: (row.tool_name as string | null) ?? null,
    resultSummary: (row.result_summary as string | null) ?? null,
    durationMs: (row.duration_ms as number | null) ?? null,
    createdAt: row.created_at as string,
  };
}

export async function listWorkflows(
  userId: string,
  supabase: SupabaseClient
): Promise<WorkflowExecutionSummary[]> {
  const { data, error } = await supabase
    .from('workflow_executions')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) handleDbError(error, 'workflow_execution');
  return (data ?? []).map((r) => mapWorkflow(r as Record<string, unknown>));
}

export async function getWorkflowDetails(
  userId: string,
  supabase: SupabaseClient,
  workflowId: string
): Promise<{ workflow: WorkflowExecutionSummary; steps: WorkflowStepEvent[] }> {
  const { data: wf, error: wfError } = await supabase
    .from('workflow_executions')
    .select('*')
    .eq('id', workflowId)
    .eq('user_id', userId)
    .maybeSingle();

  if (wfError) handleDbError(wfError, 'workflow_execution');
  if (!wf) throw new NotFoundError('Workflow execution not found');

  const { data: steps, error: stepsError } = await supabase
    .from('workflow_steps')
    .select('*')
    .eq('workflow_execution_id', workflowId)
    .eq('user_id', userId)
    .order('step_index', { ascending: true });

  if (stepsError) handleDbError(stepsError, 'workflow_step');

  return {
    workflow: mapWorkflow(wf as Record<string, unknown>),
    steps: (steps ?? []).map((s) => mapStep(s as Record<string, unknown>)),
  };
}

export async function queueWorkflow(
  userId: string,
  supabase: SupabaseClient,
  input: { goal: string; mode: 'reactive' | 'proactive'; backgroundJobId?: string }
): Promise<WorkflowExecutionSummary> {
  if (input.backgroundJobId) {
    const { data: existing, error: existingError } = await supabase
      .from('workflow_executions')
      .select('*')
      .eq('user_id', userId)
      .eq('source_job_id', input.backgroundJobId)
      .maybeSingle();
    if (existingError) handleDbError(existingError, 'workflow_execution');
    if (existing) return mapWorkflow(existing as Record<string, unknown>);
  }
  const { data: wf, error: wfError } = await supabase
    .from('workflow_executions')
    .insert({
      user_id: userId,
      mode: input.mode,
      goal: input.goal,
      status: 'queued',
      step_count: 1,
      max_steps: 25,
      source_job_id: input.backgroundJobId ?? null,
    })
    .select('*')
    .single();

  if (wfError?.code === '23505' && input.backgroundJobId) {
    const { data: existing, error: existingError } = await supabase
      .from('workflow_executions')
      .select('*')
      .eq('user_id', userId)
      .eq('source_job_id', input.backgroundJobId)
      .maybeSingle();
    if (existingError) handleDbError(existingError, 'workflow_execution');
    if (existing) return mapWorkflow(existing as Record<string, unknown>);
  }
  if (wfError) handleDbError(wfError, 'workflow_execution');

  const wfId = (wf as { id: string }).id;
  await supabase.from('workflow_steps').insert({
    user_id: userId,
    workflow_execution_id: wfId,
    step_index: 1,
    event_type: 'goal_received',
    agent_name: 'orchestrator',
    status: 'completed',
    action_summary: 'Goal persisted and waiting for the LangGraph runner.',
  });

  return mapWorkflow(wf as Record<string, unknown>);
}

export async function runQueuedWorkflow(
  userId: string,
  supabase: SupabaseClient,
  workflowId: string
): Promise<WorkflowExecutionSummary> {
  const workflow = await claimQueuedWorkflow(userId, supabase, workflowId);
  await runWorkflowGraph(userId, supabase, workflow);
  const { data, error } = await supabase
    .from('workflow_executions')
    .select('*')
    .eq('id', workflowId)
    .eq('user_id', userId)
    .single();
  if (error) handleDbError(error, 'workflow_execution');
  return mapWorkflow(data as Record<string, unknown>);
}

export async function cancelWorkflow(
  userId: string,
  supabase: SupabaseClient,
  workflowId: string
): Promise<WorkflowExecutionSummary> {
  const { data, error } = await supabase
    .from('workflow_executions')
    .update({ status: 'cancelled', completed_at: new Date().toISOString() })
    .eq('id', workflowId)
    .eq('user_id', userId)
    .eq('status', 'queued')
    .select('*')
    .maybeSingle();

  if (error) handleDbError(error, 'workflow_execution');
  if (!data) throw new NotFoundError('Queued workflow not found');
  return mapWorkflow(data as Record<string, unknown>);
}
