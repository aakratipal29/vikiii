import { useEffect, useState } from 'react';
import { Brain, Plus, Trash2 } from 'lucide-react';
import type { MemoryCategory, MemoryItem } from '@vikiii/shared';
import { EmptyState } from '../components/common/EmptyState';
import { extractApiErrorMessage, workspaceApi } from '../services/workspaceApi';

const CATEGORIES: MemoryCategory[] = ['user', 'project', 'execution'];

export function MemoryManagerPage() {
  const [category, setCategory] = useState<MemoryCategory>('user');
  const [items, setItems] = useState<MemoryItem[]>([]);
  const [keyInput, setKeyInput] = useState('');
  const [valueInput, setValueInput] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function load(cat: MemoryCategory) {
    try {
      setItems(await workspaceApi.listMemories(cat));
      setError(null);
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to load memories.'));
    }
  }

  useEffect(() => {
    void load(category);
  }, [category]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!keyInput.trim() || !valueInput.trim()) return;
    try {
      const created = await workspaceApi.createMemory({
        category,
        key: keyInput.trim(),
        content: { value: valueInput.trim() },
      });
      setItems((prev) => [created, ...prev]);
      setKeyInput('');
      setValueInput('');
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to save memory.'));
    }
  }

  async function handleDelete(id: string) {
    try {
      await workspaceApi.deleteMemory(id);
      setItems((prev) => prev.filter((m) => m.id !== id));
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Unable to delete memory.'));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Memory Manager</h1>
        <p className="text-sm text-slate-500">
          Inspect, add, or delete User, Project, and Execution memories. Vikiii tracks provenance
          and never treats unverified assumptions as confirmed facts.
        </p>
      </div>

      <div className="flex gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-lg px-4 py-2 text-xs font-semibold capitalize ${
              category === cat
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {cat} Memory
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleCreate}
        className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-end gap-3"
      >
        <div className="flex-1 min-w-[160px]">
          <label className="block text-xs font-medium text-slate-600">Memory Key</label>
          <input
            type="text"
            value={keyInput}
            onChange={(e) => setKeyInput(e.target.value)}
            placeholder="e.g., preferred_reminder_lead_days"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <div className="flex-1 min-w-[220px]">
          <label className="block text-xs font-medium text-slate-600">Value</label>
          <input
            type="text"
            value={valueInput}
            onChange={(e) => setValueInput(e.target.value)}
            placeholder="e.g., 3 days before deadline"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          <Plus className="h-4 w-4" /> Store Memory
        </button>
      </form>

      {items.length === 0 ? (
        <EmptyState
          icon={<Brain className="h-5 w-5" />}
          title={`No ${category} memories stored`}
          description="Add explicit preferences or project facts above."
        />
      ) : (
        <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white shadow-sm">
          {items.map((m) => (
            <div key={m.id} className="flex items-start justify-between gap-4 p-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">{m.key}</p>
                <pre className="mt-1 text-xs text-slate-600 whitespace-pre-wrap">
                  {JSON.stringify(m.content, null, 2)}
                </pre>
                <p className="mt-1 text-[11px] text-slate-400">
                  Provenance: {m.provenance} · {m.isUserConfirmed ? 'User Confirmed' : 'AI Observed'} ·{' '}
                  {new Date(m.updatedAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleDelete(m.id)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                aria-label="Delete memory"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
