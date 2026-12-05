import { useEffect, useState } from 'react';
import { FlaskConical, Link2, RefreshCw, Unlink } from 'lucide-react';
import type { ConnectedAccountSummary } from '@vikiii/shared';
import { StatusBadge } from '../components/common/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { extractApiErrorMessage, workspaceApi } from '../services/workspaceApi';

const PROVIDERS: Array<{ id: 'gmail' | 'google_calendar'; label: string; scopeSummary: string }> = [
  {
    id: 'gmail',
    label: 'Gmail',
    scopeSummary: 'Least-privilege scopes: gmail.readonly + gmail.compose (drafts only)',
  },
  {
    id: 'google_calendar',
    label: 'Google Calendar',
    scopeSummary: 'Least-privilege scopes: calendar.readonly + calendar.events (approval-gated)',
  },
];

export function SettingsPage() {
  const { user, profile, updateProfile } = useAuth();
  const [fullName, setFullName] = useState(profile?.fullName ?? '');
  const [timezone, setTimezone] = useState(profile?.timezone ?? 'UTC');
  const [accounts, setAccounts] = useState<ConnectedAccountSummary[]>([]);
  const [googleOAuthConfigured, setGoogleOAuthConfigured] = useState(false);
  const [webSearchProvider, setWebSearchProvider] = useState('wikipedia_public');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFullName(profile?.fullName ?? '');
    setTimezone(profile?.timezone ?? 'UTC');
  }, [profile]);

  async function loadIntegrations() {
    try {
      const data = await workspaceApi.listIntegrations();
      setAccounts(data.accounts);
      setGoogleOAuthConfigured(data.capabilities.googleOAuthConfigured);
      setWebSearchProvider(data.capabilities.webSearchProvider);
    } catch {
      setAccounts([]);
    }
  }

  useEffect(() => {
    void loadIntegrations();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await updateProfile({ fullName: fullName.trim() || null, timezone: timezone.trim() });
      setMessage('Profile settings saved.');
    } catch (err) {
      setError(extractApiErrorMessage(err, 'Failed to save profile settings.'));
    }
  }

  async function handleConnectOAuth(provider: 'gmail' | 'google_calendar') {
    setError(null);
    try {
      const url = await workspaceApi.getGoogleConnectUrl(provider);
      window.location.href = url;
    } catch (err) {
      setError(extractApiErrorMessage(err, `Unable to start ${provider} OAuth.`));
    }
  }

  async function handleEnableTestMode(provider: 'gmail' | 'google_calendar') {
    setError(null);
    setMessage(null);
    try {
      const res = await workspaceApi.enableTestMode(provider);
      setMessage(
        `Enabled Local Test Mode for ${provider.replace('_', ' ')} (${res.syncedCount} sample items loaded).`
      );
      await loadIntegrations();
    } catch (err) {
      setError(extractApiErrorMessage(err, `Unable to enable test mode for ${provider}.`));
    }
  }

  async function handleSync(provider: 'gmail' | 'google_calendar') {
    setError(null);
    setMessage(null);
    try {
      const res = await workspaceApi.syncIntegration(provider);
      setMessage(`Synced ${res.syncedCount} items (${res.mode}). Source analysis and matching automations are queued in the background.`);
      await loadIntegrations();
    } catch (err) {
      setError(extractApiErrorMessage(err, `Sync failed for ${provider}.`));
    }
  }

  async function handleDisconnect(provider: string) {
    setError(null);
    setMessage(null);
    try {
      await workspaceApi.disconnectIntegration(provider);
      setMessage(`Disconnected ${provider.replace('_', ' ')}.`);
      await loadIntegrations();
    } catch (err) {
      setError(extractApiErrorMessage(err, `Disconnect failed for ${provider}.`));
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Settings & Integrations</h1>
        <p className="text-sm text-slate-500">
          Manage your profile, time zone, OAuth integrations, and Local Test Mode fixtures.
        </p>
      </div>

      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 max-w-3xl"
      >
        <h2 className="font-semibold text-slate-900">Profile & Time Zone</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-600">Email</label>
            <input
              type="text"
              value={user?.email ?? ''}
              disabled
              className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-600">Time Zone</label>
            <input
              type="text"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </div>
        </div>
        <button
          type="submit"
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700"
        >
          Save Profile
        </button>
      </form>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-semibold text-slate-900">Authorized Data Sources</h2>
            <p className="text-xs text-slate-500">
              Web Search provider: <code>{webSearchProvider}</code> · Google OAuth:{' '}
              {googleOAuthConfigured ? 'Configured' : 'Not configured (Local Test Mode available)'}
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {PROVIDERS.map((p) => {
            const acc = accounts.find((a) => a.provider === p.id);
            const status = acc?.status ?? 'disconnected';
            const isConnectedOrTest = status === 'connected' || status === 'test_mode';

            return (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="font-semibold text-slate-900">{p.label}</p>
                    <StatusBadge value={status} />
                  </div>
                  <p className="text-xs text-slate-600">{p.scopeSummary}</p>
                  {acc?.providerAccountEmail && (
                    <p className="text-xs text-slate-500">Account: {acc.providerAccountEmail}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {googleOAuthConfigured && (
                    <button
                      type="button"
                      onClick={() => handleConnectOAuth(p.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {status === 'needs_reconnect' ? 'Reconnect Google' : 'Connect OAuth'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleEnableTestMode(p.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                  >
                    <FlaskConical className="h-3.5 w-3.5" />
                    Enable Local Test Mode
                  </button>
                  {isConnectedOrTest && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSync(p.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Sync Now
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDisconnect(p.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-50"
                      >
                        <Unlink className="h-3.5 w-3.5" />
                        Disconnect
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
