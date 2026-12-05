import type { SupabaseClient } from '@supabase/supabase-js';
import type { ApprovalRequest } from '@vikiii/shared';
import { handleDbError } from '../utils/dbError.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';
import { z } from 'zod';
import { sendGmailMessage } from '../integrations/gmail/gmail.service.js';
import { createCalendarEvent } from '../integrations/googleCalendar/calendar.service.js';
import { recordWorkflowTimeSavings } from './analytics.service.js';
import { logger } from '../utils/logger.js';

function mapApproval(row: Record<string, unknown>): ApprovalRequest {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    workflowExecutionId: (row.workflow_execution_id as string | null) ?? null,
    actionType: row.action_type as string,
    proposedAction: row.proposed_action as string,
    actionPayload: (row.action_payload as Record<string, unknown>) ?? {},
    reason: row.reason as string,
    sourceEvidence: (row.source_evidence as string | null) ?? null,
    expectedImpact: row.expected_impact as string,
    destinationResource: row.destination_resource as string,
    permissionsInvolved: (row.permissions_involved as string[]) ?? [],
    riskLevel: row.risk_level as ApprovalRequest['riskLevel'],
    status: row.status as ApprovalRequest['status'],
    userEditedPayload: (row.user_edited_payload as Record<string, unknown> | null) ?? null,
    decisionNote: (row.decision_note as string | null) ?? null,
    explanationResponse: (row.explanation_response as string | null) ?? null,
    decidedAt: (row.decided_at as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export async function listApprovals(
  userId: string,
  supabase: SupabaseClient,
  status?: string
): Promise<ApprovalRequest[]> {
  let query = supabase
    .from('approvals')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (status) query = query.eq('status', status);

  const { data, error } = await query;
  if (error) handleDbError(error, 'approval');
  return (data ?? []).map((r) => mapApproval(r as Record<string, unknown>));
}

export async function decideApproval(
  userId: string,
  supabase: SupabaseClient,
  approvalId: string,
  decision: 'approved' | 'rejected',
  input?: { editedPayload?: Record<string, unknown>; decisionNote?: string }
): Promise<ApprovalRequest> {
  const { data: existing, error: fetchError } = await supabase
    .from('approvals')
    .select('*')
    .eq('id', approvalId)
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchError) handleDbError(fetchError, 'approval');
  if (!existing) throw new NotFoundError('Approval request not found');

  if ((existing as { status: string }).status !== 'pending') {
    throw new ConflictError('This approval request has already been decided');
  }

  const actionType = String((existing as Record<string, unknown>).action_type);
  const payload = input?.editedPayload ?? (existing as Record<string, unknown>).action_payload as Record<string, unknown>;
  const parsed = actionType === 'send_email'
    ? z.object({ to: z.string().email().max(254), subject: z.string().trim().min(1).max(160), body: z.string().trim().min(1).max(4000) }).strict().safeParse(payload)
    : actionType === 'calendar_write'
      ? z.object({ summary: z.string().trim().min(1).max(200), start: z.string().datetime({ offset: true }), end: z.string().datetime({ offset: true }), description: z.string().max(2000) }).strict().refine((value) => Date.parse(value.end) > Date.parse(value.start)).safeParse(payload)
      : null;
  if (decision === 'approved' && (!parsed || !parsed.success)) {
    throw new ConflictError('This approval has an unsupported action or invalid payload; it remains pending.');
  }

  const nextStatus =
    decision === 'approved' && input?.editedPayload ? 'edited' : decision;

  const { data: updated, error: updateError } = await supabase
    .from('approvals')
    .update({
      status: nextStatus,
      user_edited_payload: input?.editedPayload ?? null,
      decision_note: input?.decisionNote ?? null,
      decided_at: new Date().toISOString(),
    })
    .eq('id', approvalId)
    .eq('user_id', userId)
    .eq('status', 'pending')
    .select('*')
    .maybeSingle();

  if (updateError) handleDbError(updateError, 'approval');
  if (!updated) throw new ConflictError('This approval request has already been decided');

  const { error: auditError } = await supabase.from('audit_logs').insert({
    user_id: userId,
    actor: 'user',
    action: `approval_${nextStatus}`,
    resource_type: 'approval',
    resource_id: approvalId,
    details: {
      actionType,
      decisionNote: input?.decisionNote ?? null,
    },
  });
  if (auditError) handleDbError(auditError, 'audit_log');

  const workflowId = (existing as Record<string, unknown>).workflow_execution_id as string | null;
  if (workflowId) {
    const { data: workflow, error: workflowError } = await supabase.from('workflow_executions')
      .select('status, final_report').eq('id', workflowId).eq('user_id', userId).maybeSingle();
    if (workflowError) handleDbError(workflowError, 'workflow_execution');
    if (decision === 'rejected') {
      const report = { ...((workflow?.final_report as Record<string, unknown> | null) ?? {}), approvalDecision: 'rejected', approvalId };
      const { error } = await supabase.from('workflow_executions').update({ status: 'completed', final_report: report, completed_at: new Date().toISOString() }).eq('id', workflowId).eq('user_id', userId);
      if (error) handleDbError(error, 'workflow_execution');
    } else {
      const approvedPayload = parsed!.success ? parsed!.data : {};
      const idempotencyKey = `approval:${approvalId}`;
      const { data: priorExecution, error: priorError } = await supabase.from('tool_executions').select('id,status,output_payload').eq('user_id', userId).eq('idempotency_key', idempotencyKey).maybeSingle();
      if (priorError) handleDbError(priorError, 'tool_execution');
      if (priorExecution) throw new ConflictError('An execution record already exists for this approval; it was not repeated.');
      const { data: toolRow, error: insertError } = await supabase.from('tool_executions').insert({
        user_id: userId, workflow_execution_id: workflowId, approval_id: approvalId,
        tool_name: actionType, idempotency_key: idempotencyKey, input_payload: approvedPayload, status: 'started', attempt_number: 1,
      }).select('id').single();
      if (insertError) handleDbError(insertError, 'tool_execution');
      const { error: runningError } = await supabase.from('workflow_executions').update({ status: 'running', completed_at: null }).eq('id', workflowId).eq('user_id', userId);
      if (runningError) handleDbError(runningError, 'workflow_execution');
      try {
        const result = actionType === 'send_email'
          ? await sendGmailMessage(userId, supabase, approvedPayload as { to: string; subject: string; body: string })
          : await createCalendarEvent(userId, supabase, approvedPayload as { summary: string; start: string; end: string; description: string });
        const output = { ...result, verified: Boolean('messageId' in result ? result.messageId : result.eventId) };
        const { error: toolError } = await supabase.from('tool_executions').update({ status: 'succeeded', output_payload: output, duration_ms: 0 }).eq('id', toolRow.id);
        if (toolError) handleDbError(toolError, 'tool_execution');
        try { await recordWorkflowTimeSavings(userId, supabase, workflowId, actionType); }
        catch (error) { logger.warn('time_savings_record_failed', { workflowId, actionType, message: error instanceof Error ? error.message : 'unknown' }); }
        const report = { ...((workflow?.final_report as Record<string, unknown> | null) ?? {}), approvalDecision: 'approved', approvalId, externalOutcome: output, guardianOutcome: { verified: output.verified } };
        const { error } = await supabase.from('workflow_executions').update({ status: 'completed', final_report: report, completed_at: new Date().toISOString(), error_message: null }).eq('id', workflowId).eq('user_id', userId);
        if (error) handleDbError(error, 'workflow_execution');
      } catch (error) {
        await supabase.from('tool_executions').update({ status: 'failed', error_code: 'APPROVED_ACTION_FAILED', error_message: error instanceof Error ? error.message.slice(0, 1000) : 'Approved action failed' }).eq('id', toolRow.id);
        await supabase.from('workflow_executions').update({ status: 'failed', completed_at: new Date().toISOString(), error_message: 'The approved action failed; inspect its tool execution record before retrying.' }).eq('id', workflowId).eq('user_id', userId);
        throw error;
      }
    }
  }

  return mapApproval(updated as Record<string, unknown>);
}

export async function explainApproval(
  userId: string,
  supabase: SupabaseClient,
  approvalId: string
): Promise<ApprovalRequest> {
  const { data: existing, error: fetchError } = await supabase
    .from('approvals')
    .select('*')
    .eq('id', approvalId)
    .eq('user_id', userId)
    .maybeSingle();

  if (fetchError) handleDbError(fetchError, 'approval');
  if (!existing) throw new NotFoundError('Approval request not found');

  const row = existing as Record<string, unknown>;
  const explanation =
    `Action "${row.proposed_action}" targets "${row.destination_resource}" ` +
    `with ${row.risk_level} risk. Required permissions: ${(
      (row.permissions_involved as string[]) ?? []
    ).join(', ') || 'none specified'}. ` +
    `Reason: ${row.reason}. Expected impact: ${row.expected_impact}.`;

  const { data: updated, error: updateError } = await supabase
    .from('approvals')
    .update({ explanation_response: explanation })
    .eq('id', approvalId)
    .eq('user_id', userId)
    .select('*')
    .single();

  if (updateError) handleDbError(updateError, 'approval');
  return mapApproval(updated as Record<string, unknown>);
}
