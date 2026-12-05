import { useEffect, useState } from 'react';
import { CheckCircle2, HelpCircle, ShieldAlert, XCircle } from 'lucide-react';
import type { ApprovalRequest } from '@vikiii/shared';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge } from '../components/common/StatusBadge';
import { extractApiErrorMessage, workspaceApi } from '../services/workspaceApi';

export function ApprovalsPage() {
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [payloadDrafts, setPayloadDrafts] = useState<Record<string, string>>({});

  async function load() {
    try {
      setApprovals(await workspaceApi.listApprovals());
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load approval requests.'));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleApprove(id: string) {
    try {
      const draft = payloadDrafts[id];
      const editedPayload = draft ? JSON.parse(draft) as Record<string, unknown> : undefined;
      const updated = await workspaceApi.approveRequest(id, editedPayload ? { editedPayload } : undefined);
      setApprovals((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Approval action failed.'));
    }
  }

  async function handleReject(id: string) {
    try {
      const updated = await workspaceApi.rejectRequest(id, 'Rejected by user');
      setApprovals((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Rejection action failed.'));
    }
  }

  async function handleExplain(id: string) {
    try {
      const updated = await workspaceApi.explainApproval(id);
      setApprovals((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to generate explanation.'));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Approval Center</h1>
        <p className="text-sm text-slate-500">
          Backend-enforced authorization gate. Consequential external actions pause here until you
          explicitly approve, edit, or reject them.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {approvals.length === 0 ? (
        <EmptyState
          icon={<ShieldAlert className="h-5 w-5" />}
          title="No approval requests yet"
          description="When an agent proposes sending an email or modifying external records, the request will pause here for your review."
        />
      ) : (
        <div className="space-y-4">
          {approvals.map((req) => (
            <article
              key={req.id}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-slate-900">{req.proposedAction}</h2>
                  <StatusBadge value={req.riskLevel} />
                  <StatusBadge value={req.status} />
                </div>
                <span className="text-xs text-slate-500">{req.destinationResource}</span>
              </div>

              <div className="grid gap-2 text-xs text-slate-600 sm:grid-cols-2">
                <p>
                  <span className="font-semibold text-slate-800">Reason:</span> {req.reason}
                </p>
                <p>
                  <span className="font-semibold text-slate-800">Expected Impact:</span>{' '}
                  {req.expectedImpact}
                </p>
                {req.sourceEvidence && (
                  <p className="sm:col-span-2">
                    <span className="font-semibold text-slate-800">Source Evidence:</span>{' '}
                    {req.sourceEvidence}
                  </p>
                )}
              </div>

              {req.explanationResponse && (
                <div className="rounded-lg border border-indigo-100 bg-indigo-50 p-3 text-xs text-indigo-900">
                  {req.explanationResponse}
                </div>
              )}

              <details className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                <summary className="cursor-pointer text-xs font-semibold text-slate-700">Review action details</summary>
                <pre className="mt-2 overflow-auto whitespace-pre-wrap text-xs text-slate-600">{JSON.stringify(req.userEditedPayload ?? req.actionPayload, null, 2)}</pre>
              </details>

              {req.status === 'pending' && (
                <div className="flex flex-wrap gap-2 pt-2">
                  <label className="basis-full text-xs text-slate-600">
                    Edit payload as JSON (optional)
                    <textarea
                      value={payloadDrafts[req.id] ?? ''}
                      onChange={(event) => setPayloadDrafts((prev) => ({ ...prev, [req.id]: event.target.value }))}
                      placeholder="Leave blank to approve the proposed details"
                      rows={4}
                      className="mt-1 w-full rounded-lg border border-slate-200 p-2 font-mono text-xs"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => handleApprove(req.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReject(req.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3.5 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Reject
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExplain(req.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <HelpCircle className="h-3.5 w-3.5" /> Explain
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
