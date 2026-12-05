import { useEffect, useState } from 'react';
import type { AnalyticsSummary } from '@vikiii/shared';
import { extractApiErrorMessage, workspaceApi } from '../services/workspaceApi';

export function AnalyticsPage() {
  const [summary, setSummary] = useState<AnalyticsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    workspaceApi
      .getAnalyticsSummary()
      .then(setSummary)
      .catch((err) => setError(extractApiErrorMessage(err, 'Unable to load analytics.')));
  }, []);

  const cards = summary
    ? [
        { label: 'Tasks Completed', value: summary.tasksCompleted },
        { label: 'Discoveries Generated', value: summary.discoveriesTotal },
        { label: 'Issues Detected', value: summary.issuesDetected },
        { label: 'Workflows Completed', value: summary.workflowsCompleted },
        { label: 'Pending Approvals', value: summary.pendingApprovals },
        { label: 'Workflows Awaiting Approval', value: summary.workflowsAwaitingApproval },
        { label: 'Failed Workflows', value: summary.workflowsFailed },
        { label: 'Recovery Attempts', value: summary.recoveryAttempts },
        { label: 'Workflow Success Rate', value: `${summary.workflowSuccessRate}%` },
        { label: 'Human Intervention Rate', value: `${summary.humanInterventionRate}%` },
        {
          label: 'Estimated Time Saved',
          value: `${summary.estimatedTimeSavedMinutes} min`,
        },
        {
          label: 'Average Workflow Duration',
          value: summary.averageWorkflowDurationSeconds === null
            ? '—'
            : `${Math.round(summary.averageWorkflowDurationSeconds / 60)} min`,
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Analytics & Time Saved</h1>
        <p className="text-sm text-slate-500">
          Every metric below is calculated directly from real task, workflow, approval, and
          time-savings database records (Estimated manual time − Actual review time).
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {summary && (
        <>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {cards.map((card) => (
            <div
              key={card.label}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <p className="text-xs font-medium text-slate-500">{card.label}</p>
              <p className="mt-2 text-2xl font-bold text-slate-900">{card.value}</p>
            </div>
          ))}
        </div>
        <p className="text-xs text-slate-500">Time saved uses documented planning estimates by action. Review minutes are currently assumed to be 0 unless entered in the source record, so treat the total as an estimate rather than measured personal time.</p>
        {summary.timeSavingsBreakdown.length > 0 && (
          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <h2 className="border-b border-slate-100 px-5 py-3 text-sm font-semibold text-slate-900">Time saved by action</h2>
            <div className="divide-y divide-slate-100">
              {summary.timeSavingsBreakdown.map((row) => (
                <div key={row.actionCategory} className="grid grid-cols-2 gap-2 px-5 py-3 text-sm sm:grid-cols-5">
                  <span className="font-medium capitalize text-slate-800">{row.actionCategory.replace(/_/g, ' ')}</span>
                  <span className="text-slate-600">{row.executions} action(s)</span>
                  <span className="text-slate-600">{row.estimatedMinutes} min estimated</span>
                  <span className="text-slate-600">{row.actualReviewMinutes} min review</span>
                  <span className="font-semibold text-indigo-700">{row.savedMinutes} min saved</span>
                </div>
              ))}
            </div>
          </section>
        )}
        </>
      )}
    </div>
  );
}
