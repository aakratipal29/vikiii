import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckSquare,
  Clock,
  Radar,
  ShieldAlert,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type {
  AnalyticsSummary,
  ApprovalRequest,
  Automation,
  Discovery,
  Task,
  WorkflowExecutionSummary,
} from '@vikiii/shared';
import { StatusBadge } from '../components/common/StatusBadge';
import {
  extractApiErrorMessage,
  isDatabaseUninitializedError,
  workspaceApi,
} from '../services/workspaceApi';

export function OverviewPage() {
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [discoveries, setDiscoveries] = useState<Discovery[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [workflows, setWorkflows] = useState<WorkflowExecutionSummary[]>([]);
  const [dbMissing, setDbMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    Promise.all([
      workspaceApi.getAnalyticsSummary(),
      workspaceApi.listDiscoveries('open'),
      workspaceApi.listTasks(),
      workspaceApi.listApprovals('pending'),
      workspaceApi.listAutomations(),
      workspaceApi.listWorkflows(),
    ])
      .then(([an, disc, tsk, app, auto, wf]) => {
        if (!active) return;
        setAnalytics(an);
        setDiscoveries(disc.slice(0, 4));
        setTasks(tsk.filter((t) => t.status !== 'completed' && t.status !== 'cancelled').slice(0, 5));
        setApprovals(app.slice(0, 4));
        setAutomations(auto.filter((a) => a.enabled).slice(0, 4));
        setWorkflows(wf.slice(0, 4));
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (isDatabaseUninitializedError(err)) {
          setDbMissing(true);
        } else {
          setError(extractApiErrorMessage(err, 'Failed to load dashboard overview.'));
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <p className="text-sm text-slate-500">Loading workspace overview...</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Workspace Overview</h1>
          <p className="text-sm text-slate-500">
            Live status across Attention Radar, tasks, approvals, automations, and workflows.
          </p>
        </div>
        <Link
          to="/app/command-center"
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Bot className="h-4 w-4" />
          New AI Goal
        </Link>
      </div>

      {dbMissing && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">Supabase Database Tables Pending Initialization</p>
            <p className="mt-1">
              Apply migrations <code>001</code> through <code>005</code> from{' '}
              <code>backend/supabase/migrations/</code> in numeric order in Supabase SQL Editor to
              activate live persistence and database role access.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* KPI Row — strictly real DB values */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Open Radar Items</span>
            <Radar className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics?.discoveriesOpen ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Pending Tasks</span>
            <CheckSquare className="h-4 w-4 text-indigo-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics?.tasksPending ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Pending Approvals</span>
            <ShieldAlert className="h-4 w-4 text-amber-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics?.pendingApprovals ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-medium uppercase tracking-wide">Time Saved (min)</span>
            <Clock className="h-4 w-4 text-emerald-600" />
          </div>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {analytics?.estimatedTimeSavedMinutes ?? 0}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Attention Radar */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Attention Radar</h2>
            <Link to="/app/radar" className="text-xs font-semibold text-indigo-600">
              View all
            </Link>
          </div>
          {discoveries.length === 0 ? (
            <p className="text-sm text-slate-500">No open discoveries yet.</p>
          ) : (
            <ul className="space-y-3">
              {discoveries.map((d) => (
                <li key={d.id} className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-medium text-slate-900">{d.title}</p>
                    <StatusBadge value={d.priority} />
                  </div>
                  <p className="mt-1 text-xs text-slate-600">{d.sourceReference}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Pending Tasks */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Pending Tasks</h2>
            <Link to="/app/tasks" className="text-xs font-semibold text-indigo-600">
              Manage tasks
            </Link>
          </div>
          {tasks.length === 0 ? (
            <p className="text-sm text-slate-500">No pending tasks yet.</p>
          ) : (
            <ul className="space-y-3">
              {tasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <span className="text-sm font-medium text-slate-900">{t.title}</span>
                  <StatusBadge value={t.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Pending Approvals */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Approval Queue</h2>
            <Link to="/app/approvals" className="text-xs font-semibold text-indigo-600">
              Review all
            </Link>
          </div>
          {approvals.length === 0 ? (
            <p className="text-sm text-slate-500">No actions awaiting approval.</p>
          ) : (
            <ul className="space-y-3">
              {approvals.map((a) => (
                <li key={a.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{a.proposedAction}</p>
                    <p className="text-xs text-slate-500">{a.destinationResource}</p>
                  </div>
                  <StatusBadge value={a.riskLevel} />
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Workflows & Automations */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">Recent Workflows & Active Automations</h2>
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <Activity className="h-3.5 w-3.5" /> {automations.length} active
            </span>
          </div>
          {workflows.length === 0 ? (
            <p className="text-sm text-slate-500">No workflow runs recorded yet.</p>
          ) : (
            <ul className="space-y-3">
              {workflows.map((w) => (
                <li key={w.id} className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 p-3">
                  <span className="truncate pr-3 text-sm text-slate-900">{w.goal}</span>
                  <StatusBadge value={w.status} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
