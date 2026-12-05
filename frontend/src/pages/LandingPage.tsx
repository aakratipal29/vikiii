import { useEffect, useState } from 'react';
import { Chip, CircularProgress } from '@mui/material';
import { Activity, CheckCircle2, Cpu, ShieldCheck, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { HealthCheckData } from '@vikiii/shared';
import { useAuth } from '../context/AuthContext';
import { fetchHealthStatus } from '../services/api';

export function LandingPage() {
  const { user } = useAuth();
  const [health, setHealth] = useState<HealthCheckData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    fetchHealthStatus()
      .then((data) => {
        if (active) {
          setHealth(data);
          setError(null);
        }
      })
      .catch(() => {
        if (active) {
          setError('Backend API is offline or unreachable on /api/v1/health.');
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white font-semibold">
              V
            </div>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">Vikiii</span>
              <span className="ml-2 text-xs font-medium text-slate-500">
                Multi-Agent Task Automation
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Chip
              size="small"
              label="Proactive Multi-Agent AI"
              color="primary"
              variant="outlined"
            />
            {user ? (
              <Link
                to="/app"
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700"
              >
                Open Workspace
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg border border-slate-200 px-3.5 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 py-14 space-y-10">
        <section className="max-w-3xl space-y-4">
          <p className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700">
            <Sparkles className="h-3.5 w-3.5" />
            Discover. Plan. Execute. Verify.
          </p>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            The AI that makes sure nothing slips through.
          </h1>
          <p className="text-lg text-slate-600">
            Vikiii proactively uncovers overlooked deadlines, unanswered emails, and unfinished
            commitments across your authorized sources—plans the work, executes safe routine
            actions, requests approval before consequential steps, and verifies every outcome.
          </p>
        </section>

        <section className="grid gap-5 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Activity className="h-5 w-5" />
            </div>
            <h2 className="font-semibold text-slate-900">Discovery Agent</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Scans authorized documents, emails, notes, and calendar events to surface
              evidence-backed obligations.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Cpu className="h-5 w-5" />
            </div>
            <h2 className="font-semibold text-slate-900">Execution Agent</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Runs real, idempotent tools for tasks, reminders, research, and email drafts while
              pausing for human approval on external mutations.
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h2 className="font-semibold text-slate-900">Guardian Agent</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Independently audits claims against source evidence, enforces safety boundaries, and
              verifies real execution outcomes.
            </p>
          </div>
        </section>

        <section className="grid gap-5 md:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-semibold text-slate-900">Reactive Mode — AI Command Center</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Give Vikiii a natural-language goal. The Orchestrator builds a plan, routes work
              across Discovery, Execution, and Guardian agents, pauses for risky approvals, and
              verifies real completion.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="font-semibold text-slate-900">Proactive Mode — Attention Radar</h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Monitors authorized files, notes, emails, and calendars to surface evidence-backed
              deadlines, unanswered requests, and conflicts before anything slips through.
            </p>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Live System Foundation Status
              </h2>
              <p className="text-sm text-slate-500">
                Real-time check against <code className="text-xs">/api/v1/health</code>
              </p>
            </div>
            {loading ? (
              <span className="inline-flex items-center gap-2 text-sm text-slate-500">
                <CircularProgress size={16} /> Checking backend...
              </span>
            ) : health ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" /> Backend Connected ({health.environment})
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                Backend Offline
              </span>
            )}
          </div>

          {error && (
            <p className="mt-4 text-sm text-amber-700">{error}</p>
          )}

          {health && (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {Object.entries(health.integrations).map(([key, configured]) => (
                <div
                  key={key}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5"
                >
                  <p className="text-xs font-medium text-slate-500">{key}</p>
                  <p
                    className={`mt-1 text-sm font-semibold ${
                      configured ? 'text-emerald-700' : 'text-slate-700'
                    }`}
                  >
                    {configured ? 'Configured' : 'Pending Setup'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
