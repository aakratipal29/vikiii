import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { searchWeb } from '../integrations/webResearch/webSearch.client.js';
import { createGmailDraft } from '../integrations/gmail/gmail.service.js';
import { createTask } from '../services/tasks.service.js';
import { handleDbError } from '../utils/dbError.js';
import { logger } from '../utils/logger.js';
import { recordWorkflowTimeSavings } from '../services/analytics.service.js';
import type { ActionProposal, DiscoveryProposal, PlanStep } from '../agents/contracts.js';

export interface WorkflowToolResult {
  id: string;
  toolName: string;
  status: 'succeeded' | 'failed' | 'blocked_approval' | 'needs_input';
  summary: string;
  output?: Record<string, unknown>;
  errorCode?: string;
}

const TASK_INTENT = /\b(create|add|make|turn|convert)\b.{0,50}\b(task|reminder)\b|\bremind me\b/i;
const REMINDER_INTENT = /\b(remind me|set (a )?reminder|create (a )?reminder)\b/i;
const MAX_RESULTS = 5;

function parseExternalAction(type: string, goal: string): Record<string, unknown> | null {
  if (type === 'send_email') {
    const match = goal.match(/\bsend email to ([\w.+-]+@[\w.-]+\.[A-Za-z]{2,})\s+subject:\s*([^\n]{1,160})\s+body:\s*([\s\S]{1,4000})$/i);
    return match ? { to: match[1]!, subject: match[2]!.trim(), body: match[3]!.trim() } : null;
  }
  const match = goal.match(/\bcreate calendar event:\s*([^;\n]{1,200});\s*start:\s*([^;\n]+);\s*end:\s*([^;\n]+)(?:;\s*description:\s*([\s\S]{0,2000}))?$/i);
  if (!match) return null;
  const start = match[2]!.trim(); const end = match[3]!.trim();
  const hasTimezone = (value: string) => /(?:Z|[+-]\d{2}:\d{2})$/i.test(value);
  if (!hasTimezone(start) || !hasTimezone(end) || !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) || Date.parse(end) <= Date.parse(start)) return null;
  return { summary: match[1]!.trim(), start, end, description: (match[4] ?? '').trim() };
}

async function proposeExternalApproval(
  supabase: SupabaseClient, userId: string, workflow: { id: string; goal: string },
  proposal: ActionProposal, discoveries: DiscoveryProposal[]
): Promise<WorkflowToolResult> {
  const payload = parseExternalAction(proposal.actionType, workflow.goal);
  if (!payload) return {
    id: proposal.id, toolName: proposal.actionType, status: 'needs_input',
    summary: proposal.actionType === 'send_email'
      ? 'Provide exact details as: send email to name@example.com subject: Subject body: Message.'
      : 'Provide exact details as: create calendar event: Title; start: 2026-12-10T14:00:00+05:30; end: 2026-12-10T15:00:00+05:30; description: Details.',
  };
  const { data: prior, error: priorError } = await supabase.from('approvals').select('id')
    .eq('user_id', userId).eq('workflow_execution_id', workflow.id).eq('action_type', proposal.actionType)
    .eq('status', 'pending').maybeSingle();
  if (priorError) handleDbError(priorError, 'approval');
  let approvalId = prior?.id as string | undefined;
  if (!approvalId) {
    const evidence = proposal.sourceItemId
      ? discoveries.find((item) => item.sourceItemId === proposal.sourceItemId)?.evidenceExcerpt ?? null
      : null;
    const { data, error } = await supabase.from('approvals').insert({
      user_id: userId, workflow_execution_id: workflow.id, action_type: proposal.actionType,
      proposed_action: proposal.summary, action_payload: payload, reason: 'Explicit user request; awaiting confirmation before external side effect.',
      source_evidence: evidence, expected_impact: proposal.actionType === 'send_email' ? `Send one email to ${payload.to}.` : `Create calendar event “${payload.summary}”.`,
      destination_resource: proposal.actionType === 'send_email' ? String(payload.to) : 'Google Calendar',
      permissions_involved: proposal.actionType === 'send_email' ? ['gmail.send'] : ['calendar.events'],
      risk_level: proposal.riskLevel, status: 'pending',
    }).select('id').single();
    if (error) handleDbError(error, 'approval');
    approvalId = data.id as string;
    await supabase.from('audit_logs').insert({ user_id: userId, actor: 'agent', action: 'approval_requested', resource_type: 'approval', resource_id: approvalId, details: { actionType: proposal.actionType, workflowId: workflow.id } });
  }
  return { id: proposal.id, toolName: proposal.actionType, status: 'blocked_approval', summary: 'Paused for your approval. No external action has been performed.', output: { approvalId } };
}

function parseExplicitDraft(goal: string): { to: string; subject: string; body: string } | null {
  const match = goal.match(/\bdraft\s+(?:an?\s+)?email\s+to\s+([\w.+-]+@[\w.-]+\.[A-Za-z]{2,})\s+subject:\s*([^\n]{1,160})\s+body:\s*([\s\S]{1,4000})$/i);
  if (!match) return null;
  return { to: match[1]!, subject: match[2]!.trim(), body: match[3]!.trim() };
}

async function readPermissions(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('automation_permissions')
    .eq('id', userId)
    .maybeSingle();
  if (error) handleDbError(error, 'profile');
  return (data?.automation_permissions ?? {}) as Record<string, unknown>;
}

async function recordToolStart(
  supabase: SupabaseClient,
  userId: string,
  workflowId: string,
  toolName: string,
  proposalId: string,
  input: Record<string, unknown>
): Promise<{ id: string; cached?: WorkflowToolResult }> {
  const idempotencyKey = crypto.createHash('sha256')
    .update(`${workflowId}:${toolName}:${proposalId}`)
    .digest('hex');
  const { data: existing, error: readError } = await supabase
    .from('tool_executions')
    .select('id, status, output_payload, error_code, error_message')
    .eq('user_id', userId)
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();
  if (readError) handleDbError(readError, 'tool_execution');
  if (existing) {
    const row = existing as Record<string, unknown>;
    if (row.status === 'succeeded') {
      return {
        id: row.id as string,
        cached: {
          id: proposalId,
          toolName,
          status: 'succeeded',
          summary: 'Reused the previously recorded tool result.',
          output: (row.output_payload as Record<string, unknown> | null) ?? {},
        },
      };
    }
    return {
      id: row.id as string,
      cached: {
        id: proposalId,
        toolName,
        status: row.status === 'blocked_approval' ? 'blocked_approval' : 'failed',
        summary: 'A prior attempt did not complete cleanly; this operation was not repeated.',
        errorCode: (row.error_code as string | null) ?? undefined,
      },
    };
  }

  const { data, error } = await supabase.from('tool_executions').insert({
    user_id: userId,
    workflow_execution_id: workflowId,
    tool_name: toolName,
    idempotency_key: idempotencyKey,
    input_payload: input,
    status: 'started',
    attempt_number: 1,
  }).select('id').single();
  if (error) {
    if (error.code === '23505') {
      return recordToolStart(supabase, userId, workflowId, toolName, proposalId, input);
    }
    handleDbError(error, 'tool_execution');
  }
  return { id: data.id as string };
}

async function finishTool(
  supabase: SupabaseClient,
  rowId: string,
  status: 'succeeded' | 'failed' | 'blocked_approval',
  result: WorkflowToolResult,
  durationMs: number
) {
  const { error } = await supabase.from('tool_executions').update({
    status,
    output_payload: result.output ?? null,
    error_code: result.errorCode ?? null,
    error_message: status === 'failed' ? result.summary.slice(0, 1000) : null,
    duration_ms: durationMs,
    updated_at: new Date().toISOString(),
  }).eq('id', rowId);
  if (error) handleDbError(error, 'tool_execution');
}

async function runLoggedTool(
  supabase: SupabaseClient,
  userId: string,
  workflowId: string,
  toolName: string,
  proposalId: string,
  input: Record<string, unknown>,
  execute: () => Promise<{ summary: string; output: Record<string, unknown> }>
): Promise<WorkflowToolResult> {
  const startedAt = Date.now();
  const record = await recordToolStart(supabase, userId, workflowId, toolName, proposalId, input);
  if (record.cached) {
    if (record.cached.status === 'succeeded') {
      try { await recordWorkflowTimeSavings(userId, supabase, workflowId, toolName, String(record.cached.output?.taskId ?? '') || undefined); }
      catch (error) { logger.warn('time_savings_record_failed', { workflowId, toolName, message: error instanceof Error ? error.message : 'unknown' }); }
    }
    return record.cached;
  }
  try {
    const result = await execute();
    const output: WorkflowToolResult = { id: proposalId, toolName, status: 'succeeded', ...result };
    await finishTool(supabase, record.id, 'succeeded', output, Date.now() - startedAt);
    try { await recordWorkflowTimeSavings(userId, supabase, workflowId, toolName, String(result.output.taskId ?? '') || undefined); }
    catch (error) { logger.warn('time_savings_record_failed', { workflowId, toolName, message: error instanceof Error ? error.message : 'unknown' }); }
    return output;
  } catch (error) {
    const result: WorkflowToolResult = {
      id: proposalId,
      toolName,
      status: 'failed',
      summary: error instanceof Error ? error.message.slice(0, 500) : 'Tool execution failed.',
      errorCode: 'TOOL_EXECUTION_FAILED',
    };
    await finishTool(supabase, record.id, 'failed', result, Date.now() - startedAt);
    return result;
  }
}

async function searchWithOneRetry(query: string) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await searchWeb(query, MAX_RESULTS);
    } catch (error) {
      lastError = error;
      if (attempt === 0) await new Promise((resolve) => setTimeout(resolve, 150));
    }
  }
  throw lastError;
}

export async function runWorkflowTools(
  userId: string,
  supabase: SupabaseClient,
  workflow: { id: string; goal: string },
  discoveries: DiscoveryProposal[],
  proposals: ActionProposal[],
  plan: PlanStep[]
): Promise<WorkflowToolResult[]> {
  const results: WorkflowToolResult[] = [];
  const explicitTaskIntent = TASK_INTENT.test(workflow.goal);
  const reminderIntent = REMINDER_INTENT.test(workflow.goal);

  if (explicitTaskIntent) {
    const permissions = await readPermissions(supabase, userId);
    const selected = discoveries.slice(0, 1);
    if (selected.length === 0) {
      results.push({
        id: 'task:goal', toolName: reminderIntent ? 'reminder' : 'task_database', status: 'needs_input',
        summary: 'A task was requested, but the workflow did not identify a specific task title or supporting source.',
      });
    } else if (permissions.allow_internal_tasks === false || (reminderIntent && permissions.allow_internal_reminders === false)) {
      results.push({
        id: `task:${selected[0]!.id}`, toolName: reminderIntent ? 'reminder' : 'task_database', status: 'blocked_approval',
        summary: 'Internal task or reminder creation is disabled in your automation permissions.',
      });
    } else {
      const discovery = selected[0]!;
      const reminderAt = reminderIntent ? discovery.deadlineAt : null;
      if (reminderIntent && !reminderAt) {
        results.push({
          id: `reminder:${discovery.id}`, toolName: 'reminder', status: 'needs_input',
          summary: 'The source did not contain a verified reminder date, so no reminder was scheduled.',
        });
      } else {
        results.push(await runLoggedTool(
          supabase, userId, workflow.id, reminderIntent ? 'reminder' : 'task_database',
          discovery.id,
          { title: discovery.title, sourceItemId: discovery.sourceItemId, reminderAt },
          async () => {
            const task = await createTask(userId, supabase, {
              title: discovery.suggestedAction.slice(0, 200),
              description: discovery.description,
              sourceItemId: discovery.sourceItemId,
              priority: 'medium',
              status: 'todo',
              dueAt: discovery.deadlineAt,
              reminderAt,
              evidenceSummary: `${discovery.sourceReference}: ${discovery.evidenceExcerpt}`.slice(0, 1000),
              origin: 'workflow',
            });
            return {
              summary: reminderIntent ? 'Created an internal task and reminder from the verified source date.' : 'Created an internal task from the verified source evidence.',
              output: { taskId: task.id, title: task.title, dueAt: task.dueAt, reminderAt: task.reminderAt },
            };
          }
        ));
      }
    }
  }

  const researchSteps = plan.filter((step) => step.actionType === 'research');
  for (const step of researchSteps.slice(0, 1)) {
    const query = workflow.goal.slice(0, 500);
    results.push(await runLoggedTool(
      supabase, userId, workflow.id, 'web_search', step.id, { query, limit: MAX_RESULTS },
      async () => {
        const response = await searchWithOneRetry(query);
        return {
          summary: `Found ${response.results.length} web result(s) using ${response.provider}.`,
          output: { provider: response.provider, results: response.results },
        };
      }
    ));
  }

  for (const step of plan.filter((candidate) => candidate.actionType === 'draft_email').slice(0, 1)) {
    const draft = parseExplicitDraft(workflow.goal);
    if (!draft) {
      results.push({
        id: step.id, toolName: 'gmail_draft', status: 'needs_input',
        summary: 'To create a Gmail draft, provide a recipient, subject, and body in the goal.',
      });
      continue;
    }
    results.push(await runLoggedTool(
      supabase, userId, workflow.id, 'gmail_draft', step.id,
      { to: draft.to, subject: draft.subject, bodyLength: draft.body.length },
      async () => {
        const created = await createGmailDraft(userId, supabase, draft);
        return {
          summary: created.mode === 'live' ? 'Created a Gmail draft.' : 'Created a labeled Local Test Mode Gmail draft fixture.',
          output: { draftId: created.draftId, mode: created.mode, to: draft.to, subject: draft.subject },
        };
      }
    ));
  }

  const externalActions = proposals.filter((proposal) =>
    ['send_email', 'calendar_write'].includes(proposal.actionType)
  );
  for (const proposal of externalActions) results.push(await proposeExternalApproval(supabase, userId, workflow, proposal, discoveries));

  return results;
}
