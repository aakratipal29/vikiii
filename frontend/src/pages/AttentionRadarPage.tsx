import { useEffect, useState } from 'react';
import { ArrowRight, Check, Radar, X } from 'lucide-react';
import type { Discovery, DiscoveryStatus } from '@vikiii/shared';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge } from '../components/common/StatusBadge';
import { extractApiErrorMessage, workspaceApi } from '../services/workspaceApi';

const STATUS_TABS: Array<{ label: string; value: DiscoveryStatus | 'all' }> = [
  { label: 'Open', value: 'open' },
  { label: 'Converted', value: 'converted_to_task' },
  { label: 'Resolved', value: 'resolved' },
  { label: 'Dismissed', value: 'dismissed' },
  { label: 'All', value: 'all' },
];

export function AttentionRadarPage() {
  const [filter, setFilter] = useState<DiscoveryStatus | 'all'>('open');
  const [discoveries, setDiscoveries] = useState<Discovery[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function load(statusFilter: DiscoveryStatus | 'all') {
    setLoading(true);
    try {
      const data = await workspaceApi.listDiscoveries(
        statusFilter === 'all' ? undefined : statusFilter
      );
      setDiscoveries(data);
      setError(null);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load Attention Radar discoveries.'));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load(filter);
  }, [filter]);

  async function handleConvert(id: string) {
    try {
      await workspaceApi.convertDiscoveryToTask(id);
      await load(filter);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to convert discovery to task.'));
    }
  }

  async function handleStatus(id: string, status: DiscoveryStatus) {
    try {
      await workspaceApi.updateDiscovery(id, { status });
      await load(filter);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to update discovery.'));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Attention Radar</h1>
        <p className="text-sm text-slate-500">
          Evidence-backed deadlines, unanswered emails, conflicts, and obligations discovered across
          your authorized sources.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setFilter(tab.value)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
              filter === tab.value
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">Scanning discoveries...</p>
      ) : discoveries.length === 0 ? (
        <EmptyState
          icon={<Radar className="h-5 w-5" />}
          title="No discoveries in this view"
          description="As you connect sources, add notes, or run Discovery workflows, evidence-backed items appear here."
        />
      ) : (
        <div className="grid gap-4">
          {discoveries.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold text-slate-900">{item.title}</h2>
                    <StatusBadge value={item.epistemicLabel} />
                    <StatusBadge value={item.priority} />
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{item.description}</p>
                </div>
                <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                  Confidence: {Math.round(item.confidence * 100)}%
                </span>
              </div>

              <div className="rounded-lg border border-slate-100 bg-slate-50 p-3 text-xs space-y-1">
                <p className="font-semibold text-slate-700">Source: {item.sourceReference}</p>
                <p className="italic text-slate-600">&ldquo;{item.evidenceExcerpt}&rdquo;</p>
                {item.deadlineAt && (
                  <p className="font-medium text-amber-800">
                    Evidence Deadline: {new Date(item.deadlineAt).toLocaleString()}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-slate-700">
                  <span className="font-semibold">Suggested action:</span> {item.suggestedAction}
                </p>

                {item.status === 'open' && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleConvert(item.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      Convert to Task <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatus(item.id, 'resolved')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      <Check className="h-3.5 w-3.5" /> Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleStatus(item.id, 'dismissed')}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50"
                    >
                      <X className="h-3.5 w-3.5" /> Dismiss
                    </button>
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
