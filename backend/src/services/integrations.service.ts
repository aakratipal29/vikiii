import type { SupabaseClient } from '@supabase/supabase-js';
import type { ConnectedAccountSummary } from '@vikiii/shared';
import { syncGmailMessages } from '../integrations/gmail/gmail.service.js';
import { type GoogleProvider } from '../integrations/google/googleOAuth.service.js';
import { syncCalendarEvents } from '../integrations/googleCalendar/calendar.service.js';
import { handleDbError } from '../utils/dbError.js';
import { ValidationError } from '../utils/errors.js';
import { enqueueAutomationEvents } from './backgroundJobs.service.js';

export function assertGoogleProvider(provider: string): GoogleProvider {
  if (provider !== 'gmail' && provider !== 'google_calendar') {
    throw new ValidationError('Provider must be "gmail" or "google_calendar"');
  }
  return provider;
}

export async function listConnectedAccounts(
  userId: string,
  supabase: SupabaseClient
): Promise<ConnectedAccountSummary[]> {
  const { data, error } = await supabase
    .from('connected_accounts')
    .select('id, provider, provider_account_email, status, scopes, last_synced_at, last_error')
    .eq('user_id', userId)
    .order('provider', { ascending: true });

  if (error) handleDbError(error, 'connected_accounts');

  return (data ?? []).map((row) => ({
    id: row.id as string,
    provider: row.provider as ConnectedAccountSummary['provider'],
    providerAccountEmail: (row.provider_account_email as string | null) ?? null,
    status: row.status as ConnectedAccountSummary['status'],
    scopes: (row.scopes as string[]) ?? [],
    lastSyncedAt: (row.last_synced_at as string | null) ?? null,
    lastError: (row.last_error as string | null) ?? null,
  }));
}

export async function enableLocalTestMode(
  userId: string,
  supabase: SupabaseClient,
  provider: GoogleProvider
): Promise<{ syncedCount: number; mode: 'test_mode' }> {
  const { error } = await supabase.from('connected_accounts').upsert(
    {
      user_id: userId,
      provider,
      provider_account_email: `local-test-${provider}@vikiii.local`,
      status: 'test_mode',
      scopes: ['local_test_fixtures'],
      encrypted_access_token: null,
      encrypted_refresh_token: null,
      last_error: null,
    },
    { onConflict: 'user_id,provider' }
  );

  if (error) handleDbError(error, 'connected_accounts');

  if (provider === 'gmail') {
    await syncGmailMessages(userId, supabase);
    await enqueueAutomationEvents(supabase, userId, 'email_sync', `test_sync:gmail:${new Date().toISOString().slice(0, 13)}`);
    return { syncedCount: 3, mode: 'test_mode' };
  }
  await syncCalendarEvents(userId, supabase);
  await enqueueAutomationEvents(supabase, userId, 'calendar_sync', `test_sync:google_calendar:${new Date().toISOString().slice(0, 13)}`);
  return { syncedCount: 2, mode: 'test_mode' };
}

export async function syncProvider(
  userId: string,
  supabase: SupabaseClient,
  provider: GoogleProvider
): Promise<{ syncedCount: number; mode: 'live' | 'test_mode' }> {
  let result: { syncedCount: number; mode: 'live' | 'test_mode' };
  if (provider === 'gmail') {
    result = await syncGmailMessages(userId, supabase);
  } else {
    result = await syncCalendarEvents(userId, supabase);
  }
  const trigger = provider === 'gmail' ? 'email_sync' : 'calendar_sync';
  await enqueueAutomationEvents(
    supabase,
    userId,
    trigger,
    `sync:${provider}:${new Date().toISOString().slice(0, 13)}`
  );
  return result;
}

export async function disconnectProvider(
  userId: string,
  supabase: SupabaseClient,
  provider: string
): Promise<void> {
  const { error } = await supabase
    .from('connected_accounts')
    .update({
      status: 'disconnected',
      encrypted_access_token: null,
      encrypted_refresh_token: null,
      token_expires_at: null,
      last_error: null,
    })
    .eq('user_id', userId)
    .eq('provider', provider);

  if (error) handleDbError(error, 'connected_accounts');

  await supabase.from('audit_logs').insert({
    user_id: userId,
    actor: 'user',
    action: 'integration_disconnected',
    resource_type: 'connected_account',
    resource_id: provider,
  });
}
