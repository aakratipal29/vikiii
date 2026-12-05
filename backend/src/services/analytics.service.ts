import type { SupabaseClient } from '@supabase/supabase-js';
import type { AnalyticsSummary } from '@vikiii/shared';
import { handleDbError } from '../utils/dbError.js';

const TIME_ESTIMATES_MINUTES: Record<string, number> = {
  task_database: 10, reminder: 8, gmail_draft: 5, web_search: 4,
  send_email: 3, calendar_write: 5,
};

export async function recordWorkflowTimeSavings(
  userId: string, supabase: SupabaseClient, workflowId: string,
  actionCategory: string, taskId?: string
): Promise<void> {
  const estimated = TIME_ESTIMATES_MINUTES[actionCategory];
  if (!estimated) return;
  const { data: existing, error: readError } = await supabase.from('time_savings').select('id')
    .eq('user_id', userId).eq('workflow_execution_id', workflowId).eq('action_category', actionCategory).maybeSingle();
  if (readError) handleDbError(readError, 'time_savings');
  if (existing) return;
  const { error } = await supabase.from('time_savings').insert({
    user_id: userId, workflow_execution_id: workflowId, task_id: taskId ?? null,
    action_category: actionCategory, estimated_manual_minutes: estimated, actual_review_minutes: 0,
    dedupe_key: `workflow:${workflowId}:${actionCategory}`,
    calculation_basis: `Planning estimate: ${estimated} manual minutes; review minutes were not reported and are provisionally recorded as 0, so savings are estimates.`,
  });
  if (error?.code === '23505') return;
  if (error) handleDbError(error, 'time_savings');
}

export async function getAnalyticsSummary(
  userId: string,
  supabase: SupabaseClient
): Promise<AnalyticsSummary> {
  const [tasksRes, discoveriesRes, workflowsRes, approvalsRes, toolsRes, savingsRes] =
    await Promise.all([
      supabase.from('tasks').select('status').eq('user_id', userId),
      supabase.from('discoveries').select('status, discovery_type').eq('user_id', userId),
      supabase.from('workflow_executions').select('status,started_at,completed_at').eq('user_id', userId),
      supabase.from('approvals').select('status').eq('user_id', userId),
      supabase.from('tool_executions').select('attempt_number').eq('user_id', userId),
      supabase.from('time_savings').select('action_category,estimated_manual_minutes,actual_review_minutes,saved_minutes').eq('user_id', userId),
    ]);

  if (tasksRes.error) handleDbError(tasksRes.error, 'tasks');
  if (discoveriesRes.error) handleDbError(discoveriesRes.error, 'discoveries');
  if (workflowsRes.error) handleDbError(workflowsRes.error, 'workflow_executions');
  if (approvalsRes.error) handleDbError(approvalsRes.error, 'approvals');
  if (toolsRes.error) handleDbError(toolsRes.error, 'tool_executions');
  if (savingsRes.error) handleDbError(savingsRes.error, 'time_savings');

  const tasks = tasksRes.data ?? [];
  const discoveries = discoveriesRes.data ?? [];
  const workflows = workflowsRes.data ?? [];
  const approvals = approvalsRes.data ?? [];
  const tools = toolsRes.data ?? [];
  const savings = savingsRes.data ?? [];

  const tasksCompleted = tasks.filter((t) => t.status === 'completed').length;
  const tasksPending = tasks.filter(
    (t) => t.status === 'todo' || t.status === 'in_progress' || t.status === 'awaiting_approval'
  ).length;

  const discoveriesOpen = discoveries.filter((d) => d.status === 'open').length;
  const issuesDetected = discoveries.filter((d) =>
    ['calendar_conflict', 'missing_document', 'incomplete_requirement'].includes(d.discovery_type)
  ).length;

  const workflowsCompleted = workflows.filter((w) => w.status === 'completed').length;
  const workflowsFailed = workflows.filter((w) => w.status === 'failed').length;
  const finishedWorkflows = workflowsCompleted + workflowsFailed;
  const workflowSuccessRate =
    finishedWorkflows > 0 ? Math.round((workflowsCompleted / finishedWorkflows) * 100) : 0;

  const pendingApprovals = approvals.filter((a) => a.status === 'pending').length;
  const humanInterventionRate =
    workflows.length > 0 ? Math.round((approvals.length / workflows.length) * 100) : 0;

  const recoveryAttempts = tools.filter((t) => Number(t.attempt_number) > 1).length;
  const estimatedTimeSavedMinutes = savings.reduce(
    (sum, row) => sum + Number(row.saved_minutes ?? 0),
    0
  );
  const durations = workflows.flatMap((workflow) => {
    if (!workflow.started_at || !workflow.completed_at) return [];
    const seconds = (Date.parse(workflow.completed_at) - Date.parse(workflow.started_at)) / 1000;
    return Number.isFinite(seconds) && seconds >= 0 ? [seconds] : [];
  });
  const breakdown = new Map<string, { executions: number; estimatedMinutes: number; actualReviewMinutes: number; savedMinutes: number }>();
  for (const row of savings) {
    const category = String(row.action_category ?? 'other');
    const current = breakdown.get(category) ?? { executions: 0, estimatedMinutes: 0, actualReviewMinutes: 0, savedMinutes: 0 };
    current.executions += 1;
    current.estimatedMinutes += Number(row.estimated_manual_minutes ?? 0);
    current.actualReviewMinutes += Number(row.actual_review_minutes ?? 0);
    current.savedMinutes += Number(row.saved_minutes ?? 0);
    breakdown.set(category, current);
  }

  return {
    tasksCompleted,
    tasksPending,
    discoveriesOpen,
    discoveriesTotal: discoveries.length,
    issuesDetected,
    workflowsCompleted,
    workflowsFailed,
    workflowsTotal: workflows.length,
    pendingApprovals,
    recoveryAttempts,
    estimatedTimeSavedMinutes: Math.round(estimatedTimeSavedMinutes * 10) / 10,
    humanInterventionRate,
    workflowSuccessRate,
    workflowsAwaitingApproval: workflows.filter((w) => w.status === 'awaiting_approval').length,
    averageWorkflowDurationSeconds: durations.length
      ? Math.round(durations.reduce((sum, value) => sum + value, 0) / durations.length)
      : null,
    timeSavingsBreakdown: [...breakdown.entries()].map(([actionCategory, values]) => ({ actionCategory, ...values })),
  };
}
