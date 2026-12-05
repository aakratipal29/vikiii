import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { handleDbError } from '../utils/dbError.js';
import { NotFoundError } from '../utils/errors.js';

const router = Router();
const terminalStatuses = new Set(['awaiting_approval', 'needs_input', 'completed', 'failed', 'cancelled']);

router.get('/stream', requireAuth, async (req, res, next) => {
  const parsedId = z.string().uuid().safeParse(req.query.workflowId);
  if (!parsedId.success) {
    res.status(400).json({ success: false, error: { code: 'VALIDATION_ERROR', message: 'A valid workflowId is required.' } });
    return;
  }
  const supabase = req.supabase;
  const userId = req.user?.id;
  if (!supabase || !userId) {
    res.status(401).json({ success: false, error: { code: 'UNAUTHORIZED', message: 'Authentication required.' } });
    return;
  }

  try {
    const { data: workflow, error } = await supabase.from('workflow_executions')
      .select('id,status').eq('id', parsedId.data).eq('user_id', userId).maybeSingle();
    if (error) handleDbError(error, 'workflow_execution');
    if (!workflow) throw new NotFoundError('Workflow execution not found');

    res.status(200);
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    const writeEvent = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    writeEvent('connected', { workflowId: workflow.id });

    let cursor = typeof req.query.after === 'string' && Number.isFinite(Date.parse(req.query.after))
      ? new Date(req.query.after).toISOString()
      : null;
    let status = String(workflow.status);
    let closed = false;
    const seen = new Set<string>();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const close = () => {
      closed = true;
      if (timer) clearTimeout(timer);
      if (!res.writableEnded) res.end();
    };
    res.on('close', close);

    const poll = async () => {
      if (closed) return;
      try {
        let query = supabase.from('workflow_steps').select('*')
          .eq('workflow_execution_id', parsedId.data).eq('user_id', userId)
          .order('created_at', { ascending: true }).limit(100);
        if (cursor) query = query.gte('created_at', cursor);
        const { data: steps, error: stepError } = await query;
        if (stepError) handleDbError(stepError, 'workflow_step');
        for (const step of steps ?? []) {
          const id = String(step.id);
          if (seen.has(id)) continue;
          seen.add(id);
          writeEvent('workflow_step', step);
          const createdAt = String(step.created_at ?? '');
          if (createdAt && (!cursor || createdAt > cursor)) cursor = createdAt;
        }

        const { data: latest, error: statusError } = await supabase.from('workflow_executions')
          .select('status,final_report,error_message,completed_at').eq('id', parsedId.data).eq('user_id', userId).maybeSingle();
        if (statusError) handleDbError(statusError, 'workflow_execution');
        if (!latest) throw new NotFoundError('Workflow execution not found');
        if (latest.status !== status) {
          status = String(latest.status);
          writeEvent('workflow_status', { status: latest.status, finalReport: latest.final_report, errorMessage: latest.error_message, completedAt: latest.completed_at });
        }
        if (terminalStatuses.has(status)) {
          writeEvent('stream_complete', { status });
          close();
          return;
        }
        writeEvent('heartbeat', { at: new Date().toISOString() });
        timer = setTimeout(poll, 1000);
      } catch (error) {
        writeEvent('stream_error', { message: error instanceof Error ? error.message : 'Unable to read workflow events.' });
        close();
      }
    };
    void poll();
  } catch (error) {
    next(error);
  }
});

export default router;
