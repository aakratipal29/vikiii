import { useState } from 'react';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function WorkspacePage() {
  const { user, profile, logout, updateProfile } = useAuth();
  const [timezone, setTimezone] = useState(profile?.timezone || 'UTC');
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handleSaveTimezone(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setStatusMsg(null);
    try {
      await updateProfile({ timezone });
      setStatusMsg('Profile updated securely via RLS-protected API.');
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data
          ?.error?.message || 'Could not update profile yet.';
      setStatusMsg(msg);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-sm font-bold text-white">
              V
            </div>
            <span className="font-bold text-slate-900">Vikiii Workspace</span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-600">{user?.email}</span>
            <button
              type="button"
              onClick={() => logout()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10 space-y-6">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-emerald-700">
            <ShieldCheck className="h-5 w-5" />
            <h1 className="text-lg font-semibold text-slate-900">
              Authenticated Session Verified
            </h1>
          </div>
          <p className="mt-2 text-sm text-slate-600">
            User ID: <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{user?.id}</code>
          </p>

          <form onSubmit={handleSaveTimezone} className="mt-5 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="tz" className="block text-xs font-medium text-slate-600">
                Timezone
              </label>
              <input
                id="tz"
                type="text"
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="mt-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
          </form>

          {statusMsg && <p className="mt-3 text-sm text-slate-600">{statusMsg}</p>}
        </div>
      </main>
    </div>
  );
}
