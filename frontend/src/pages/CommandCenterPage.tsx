import { useEffect, useState } from 'react';
import { Bot, Play, Sparkles, XCircle } from 'lucide-react';
import type { WorkflowExecutionSummary, WorkflowStepEvent } from '@vikiii/shared';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge } from '../components/common/StatusBadge';
import { extractApiErrorMessage, workspaceApi } from '../services/workspaceApi';
import { useAuth } from '../context/AuthContext';

const SUGGESTED_GOALS = [
  'Organize my next month. Review my emails, calendar, documents, and notes. Find anything important I might be forgetting, prioritize it, and handle routine tasks.',
  'Audit my uploaded documents for upcoming deadlines and create prioritized tasks with reminders.',
  'Check unanswered emails from the last 7 days and draft polite follow-up replies for my approval.',
];

export function CommandCenterPage() {
  const { accessToken } = useAuth();
  const [goal, setGoal] = useState('');
  const [workflows, setWorkflows] = useState<WorkflowExecutionSummary[]>([]);
  const [selected, setSelected] = useState<{
    workflow: WorkflowExecutionSummary;
    steps: WorkflowStepEvent[];
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadWorkflows() {
    try {
      const list = await workspaceApi.listWorkflows();
      setWorkflows(list);
      if (list[0]) {
        const detail = await workspaceApi.getWorkflowDetails(list[0].id);
        setSelected(detail);
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load workflows.'));
    }
  }

  useEffect(() => {
    void loadWorkflows();
  }, []);

  useEffect(() => {
    const workflowId = selected?.workflow.id;
    if (!workflowId || !accessToken || !['queued', 'running'].includes(selected.workflow.status)) return;
    const controller = new AbortController();
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    void (async () => {
      while (!controller.signal.aborted) {
        try {
          await workspaceApi.streamWorkflowEvents(workflowId, accessToken, controller.signal, (event, payload) => {
            if (event === 'workflow_step' && typeof payload.id === 'string') {
              const step: WorkflowStepEvent = {
                id: payload.id, workflowExecutionId: String(payload.workflow_execution_id),
                stepIndex: Number(payload.step_index), eventType: String(payload.event_type),
                agentName: payload.agent_name as WorkflowStepEvent['agentName'],
                status: payload.status as WorkflowStepEvent['status'], actionSummary: String(payload.action_summary),
                toolName: (payload.tool_name as string | null) ?? null,
                resultSummary: (payload.result_summary as string | null) ?? null,
                durationMs: (payload.duration_ms as number | null) ?? null, createdAt: String(payload.created_at),
              };
              setSelected((current) => current?.workflow.id === workflowId && !current.steps.some((item) => item.id === step.id)
                ? { ...current, steps: [...current.steps, step].sort((a, b) => a.stepIndex - b.stepIndex) }
                : current);
            }
            if (event === 'workflow_status' || event === 'stream_complete') {
              const nextStatus = String(payload.status ?? 'completed') as WorkflowExecutionSummary['status'];
              setSelected((current) => current?.workflow.id === workflowId
                ? { ...current, workflow: { ...current.workflow, status: nextStatus,
                    ...(payload.finalReport ? { finalReport: payload.finalReport as Record<string, unknown> } : {}),
                    ...(typeof payload.errorMessage === 'string' ? { errorMessage: payload.errorMessage } : {}),
                    ...(typeof payload.completedAt === 'string' ? { completedAt: payload.completedAt } : {}) } }
                : current);
              setWorkflows((current) => current.map((item) => item.id === workflowId ? { ...item, status: nextStatus } : item));
            }
            if (event === 'stream_error') setError(String(payload.message ?? 'Live workflow updates are unavailable.'));
          });
          if (!controller.signal.aborted) await loadWorkflows();
        } catch {
          if (!controller.signal.aborted) await wait(1200);
        }
      }
    })();
    return () => controller.abort();
  }, [selected?.workflow.id, selected?.workflow.status, accessToken]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!goal.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      const created = await workspaceApi.createWorkflow({ goal: goal.trim(), mode: 'reactive' });
      setWorkflows((prev) => [created, ...prev]);
      setSelected({ workflow: created, steps: [] });
      const completed = await workspaceApi.runWorkflow(created.id);
      setGoal('');
      setWorkflows((prev) => prev.map((workflow) => workflow.id === completed.id ? completed : workflow));
      const detail = await workspaceApi.getWorkflowDetails(completed.id);
      setSelected(detail);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to queue workflow.'));
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSelect(id: string) {
    try {
      const detail = await workspaceApi.getWorkflowDetails(id);
      setSelected(detail);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load workflow trace.'));
    }
  }

  async function handleCancel(id: string) {
    try {
      const updated = await workspaceApi.cancelWorkflow(id);
      setWorkflows((prev) => prev.map((w) => (w.id === id ? updated : w)));
      if (selected?.workflow.id === id) {
        setSelected({ ...selected, workflow: updated });
      }
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to cancel workflow.'));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">AI Command Center</h1>
        <p className="text-sm text-slate-500">
          Submit a goal. Vikiii plans, checks authorized sources, and uses permitted tools only when
          your request is explicit. External writes stay approval-gated.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4"
      >
        <label htmlFor="goal-input" className="block text-sm font-semibold text-slate-900">
          What should Vikiii handle for you?
        </label>
        <textarea
          id="goal-input"
          rows={3}
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
          placeholder="Example: Organize my next month. Review emails, calendar, documents, and notes..."
          className="w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_GOALS.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => setGoal(sample)}
                className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <Sparkles className="h-3 w-3 text-indigo-600" />
                Example {idx + 1}
              </button>
            ))}
          </div>

          <button
            type="submit"
            disabled={submitting || goal.trim().length < 3}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
          >
            <Play className="h-4 w-4" />
            {submitting ? 'Submitting...' : 'Submit Goal'}
          </button>
        </div>
      </form>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-2 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Workflow History</h2>
          {workflows.length === 0 ? (
            <EmptyState
              icon={<Bot className="h-5 w-5" />}
              title="No workflow executions yet"
              description="Submit your first goal above to create a tracked workflow execution."
            />
          ) : (
            <div className="space-y-2">
              {workflows.map((wf) => (
                <button
                  key={wf.id}
                  type="button"
                  onClick={() => handleSelect(wf.id)}
                  className={`w-full rounded-xl border p-4 text-left transition-colors ${
                    selected?.workflow.id === wf.id
                      ? 'border-indigo-300 bg-indigo-50/50'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge value={wf.status} />
                    <span className="text-xs text-slate-400">
                      {new Date(wf.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm font-medium text-slate-900">{wf.goal}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-3">
          {selected ? (
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-semibold text-slate-900">Execution Trace</h2>
                    <StatusBadge value={selected.workflow.status} />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">{selected.workflow.goal}</p>
                </div>
                {(selected.workflow.status === 'queued' ||
                  selected.workflow.status === 'running' ||
                  selected.workflow.status === 'awaiting_approval') && (
                  <button
                    type="button"
                    onClick={() => handleCancel(selected.workflow.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Cancel
                  </button>
                )}
              </div>

              {selected.steps.length === 0 ? (
                <p className="text-sm text-slate-500">No steps recorded yet.</p>
              ) : (
                <ol className="space-y-3">
                  {selected.steps.map((step) => (
                    <li
                      key={step.id}
                      className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-sm"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-800 capitalize">
                          {step.agentName} · {step.eventType.replace(/_/g, ' ')}
                        </span>
                        <StatusBadge value={step.status} />
                      </div>
                      <p className="mt-1 text-slate-600">{step.actionSummary}</p>
                      {step.resultSummary && (
                        <p className="mt-1 text-xs text-slate-500">{step.resultSummary}</p>
                      )}
                    </li>
                  ))}
                </ol>
              )}

              {selected.workflow.plan.length > 0 && (
                <section className="space-y-2 border-t border-slate-100 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900">Orchestrator Plan</h3>
                  <ol className="space-y-2">
                    {selected.workflow.plan.map((step) => (
                      <li key={step.step} className="rounded-lg bg-indigo-50/60 p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-800">{step.step}. {step.title}</span>
                          <StatusBadge value={step.status} />
                        </div>
                        <p className="mt-1 text-xs capitalize text-slate-500">Assigned agent: {step.agent}</p>
                      </li>
                    ))}
                  </ol>
                </section>
              )}

              {Array.isArray(selected.workflow.finalReport?.proposedActions) && (
                <section className="space-y-2 border-t border-slate-100 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900">Action Proposals</h3>
                  {(selected.workflow.finalReport.proposedActions as Array<{
                    id: string;
                    summary: string;
                    status: string;
                    requiresApproval: boolean;
                  }>).map((action) => (
                    <div key={action.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-800">{action.summary}</span>
                        <StatusBadge value={action.status} />
                      </div>
                      {action.requiresApproval && (
                        <p className="mt-1 text-xs text-amber-700">Approval required before any external action.</p>
                      )}
                    </div>
                  ))}
                </section>
              )}

              {Array.isArray(selected.workflow.finalReport?.toolResults) && (
                <section className="space-y-2 border-t border-slate-100 pt-4">
                  <h3 className="text-sm font-semibold text-slate-900">Tool Results</h3>
                  {(selected.workflow.finalReport.toolResults as Array<{
                    id: string;
                    toolName: string;
                    summary: string;
                    status: string;
                    output?: Record<string, unknown>;
                  }>).map((result) => (
                    <div key={result.id} className="rounded-lg border border-slate-200 p-3 text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium capitalize text-slate-800">{result.toolName.replace(/_/g, ' ')}</span>
                        <StatusBadge value={result.status} />
                      </div>
                      <p className="mt-1 text-slate-600">{result.summary}</p>
                      {typeof result.output?.taskId === 'string' && (
                        <p className="mt-1 text-xs text-slate-500">Created task ID: {result.output.taskId}</p>
                      )}
                    </div>
                  ))}
                </section>
              )}
            </div>
          ) : (
            <EmptyState
              icon={<Bot className="h-5 w-5" />}
              title="Select a workflow"
              description="Inspect the orchestrator plan, agent handoffs, tool calls, and Guardian verification."
            />
          )}
        </div>
      </div>
    </div>
  );
}
