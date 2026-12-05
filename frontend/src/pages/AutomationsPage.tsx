import { useEffect, useState } from 'react';
import { Activity, Plus, Trash2 } from 'lucide-react';
import type { Automation } from '@vikiii/shared';
import { EmptyState } from '../components/common/EmptyState';
import { StatusBadge } from '../components/common/StatusBadge';
import { extractApiErrorMessage, workspaceApi } from '../services/workspaceApi';

export function AutomationsPage() {
  const [items, setItems] = useState<Automation[]>([]);
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState<Automation['triggerType']>('schedule');
  const [cronExpression, setCronExpression] = useState('0 8 * * *');
  const [goalTemplate, setGoalTemplate] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      setItems(await workspaceApi.listAutomations());
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load automations.'));
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || !goalTemplate.trim()) return;
    try {
      const created = await workspaceApi.createAutomation({
        name: name.trim(),
        triggerType,
        cronExpression: triggerType === 'schedule' ? cronExpression.trim() : undefined,
        goalTemplate: goalTemplate.trim(),
      });
      setItems((prev) => [created, ...prev]);
      setName('');
      setGoalTemplate('');
      setError(null);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to create automation.'));
    }
  }

  async function handleToggle(item: Automation) {
    try {
      const updated = await workspaceApi.updateAutomation(item.id, { enabled: !item.enabled });
      setItems((prev) => prev.map((a) => (a.id === item.id ? updated : a)));
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to toggle automation.'));
    }
  }

  async function handleDelete(id: string) {
    try {
      await workspaceApi.deleteAutomation(id);
      setItems((prev) => prev.filter((a) => a.id !== id));
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to delete automation.'));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Automations</h1>
        <p className="text-sm text-slate-500">
          Configure proactive scans triggered by schedules, file uploads, notes, or synced accounts.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm grid gap-4 md:grid-cols-2"
      >
        <div>
          <label className="block text-xs font-medium text-slate-600">Automation Name</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Morning Important Email Check"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">Trigger</label>
            <select
              value={triggerType}
              onChange={(e) => setTriggerType(e.target.value as Automation['triggerType'])}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            >
              <option value="schedule">Schedule (Cron)</option>
              <option value="file_upload">File Upload</option>
              <option value="note_change">Note Updated</option>
              <option value="email_sync">Email Sync</option>
              <option value="calendar_sync">Calendar Sync</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Cron Schedule (UTC)</label>
            <input
              type="text"
              value={cronExpression}
              disabled={triggerType !== 'schedule'}
              onChange={(e) => setCronExpression(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
            />
          </div>
        </div>
        <div className="md:col-span-2">
          <label className="block text-xs font-medium text-slate-600">Goal Template</label>
          <input
            type="text"
            value={goalTemplate}
            onChange={(e) => setGoalTemplate(e.target.value)}
            placeholder="Scan unread emails for requests needing a reply and create Attention Radar discoveries."
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="md:col-span-2 flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" /> Create Automation
          </button>
        </div>
      </form>

      {items.length === 0 ? (
        <EmptyState
          icon={<Activity className="h-5 w-5" />}
          title="No automations configured"
          description="Create an automation above to monitor uploaded documents, notes, or schedules."
        />
      ) : (
        <div className="grid gap-4">
          {items.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h2 className="font-semibold text-slate-900">{item.name}</h2>
                  <StatusBadge value={item.lastStatus} />
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                    {item.triggerType}
                    {item.cronExpression ? ` (${item.cronExpression})` : ''}
                  </span>
                </div>
                <p className="text-sm text-slate-600">{item.goalTemplate}</p>
                {item.nextRunAt && (
                  <p className="text-xs text-slate-500">
                    Next run: {new Date(item.nextRunAt).toLocaleString(undefined, { timeZone: 'UTC', timeZoneName: 'short' })}
                  </p>
                )}
                {item.lastError && (
                  <p className="text-xs text-red-600">Last error: {item.lastError}</p>
                )}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleToggle(item)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    item.enabled
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'bg-slate-100 text-slate-600 border border-slate-200'
                  }`}
                >
                  {item.enabled ? 'Enabled' : 'Disabled'}
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label="Delete automation"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
