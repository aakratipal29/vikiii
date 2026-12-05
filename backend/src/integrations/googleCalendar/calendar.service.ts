import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { handleDbError } from '../../utils/dbError.js';
import { AppError } from '../../utils/errors.js';
import { getValidGoogleAccessToken } from '../google/googleOAuth.service.js';
import { enqueueSourceAnalysis } from '../../services/backgroundJobs.service.js';

const LOCAL_TEST_EVENTS = [
  {
    externalId: 'test-cal-001',
    summary: 'Capstone Demo Review with Mentor',
    start: '2026-12-10T14:00:00Z',
    end: '2026-12-10T15:00:00Z',
    description: 'Mandatory milestone review. Overlaps with proposed Q4 Architecture Walkthrough.',
  },
  {
    externalId: 'test-cal-002',
    summary: 'Tax & Reimbursement Receipt Cutoff',
    start: '2026-12-20T17:00:00Z',
    end: '2026-12-20T17:30:00Z',
    description: 'Final submission window for December travel and equipment invoices.',
  },
];

export async function syncCalendarEvents(
  userId: string,
  supabase: SupabaseClient
): Promise<{ syncedCount: number; mode: 'live' | 'test_mode' }> {
  const { data: account, error: accErr } = await supabase
    .from('connected_accounts')
    .select('id, status')
    .eq('user_id', userId)
    .eq('provider', 'google_calendar')
    .maybeSingle();

  if (accErr) handleDbError(accErr, 'connected_accounts');
  if (!account || account.status === 'disconnected') {
    throw new AppError(
      'Google Calendar is not connected. Connect Calendar or enable Local Test Mode.',
      400,
      'INTEGRATION_NOT_CONNECTED'
    );
  }

  let events: Array<{
    externalId: string;
    summary: string;
    start: string;
    end: string;
    description: string;
    isTestFixture: boolean;
  }> = [];

  if (account.status === 'test_mode') {
    events = LOCAL_TEST_EVENTS.map((e) => ({ ...e, isTestFixture: true }));
  } else {
    const accessToken = await getValidGoogleAccessToken(userId, 'google_calendar');
    const url = new URL('https://www.googleapis.com/calendar/v3/calendars/primary/events');
    url.searchParams.set('singleEvents', 'true');
    url.searchParams.set('orderBy', 'startTime');
    url.searchParams.set('timeMin', new Date().toISOString());
    url.searchParams.set('maxResults', '20');

    const resp = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });

    if (!resp.ok) {
      throw new AppError(`Calendar sync failed (${resp.status})`, 502, 'CALENDAR_SYNC_FAILED');
    }

    const data = (await resp.json()) as {
      items?: Array<{
        id: string;
        summary?: string;
        description?: string;
        start?: { dateTime?: string; date?: string };
        end?: { dateTime?: string; date?: string };
      }>;
    };

    events = (data.items ?? []).map((ev) => ({
      externalId: ev.id,
      summary: ev.summary ?? '(Untitled Event)',
      start: ev.start?.dateTime ?? ev.start?.date ?? '',
      end: ev.end?.dateTime ?? ev.end?.date ?? '',
      description: ev.description ?? '',
      isTestFixture: false,
    }));
  }

  let syncedCount = 0;
  for (const ev of events) {
    const dedupeKey = `gcal:${ev.externalId}`;
    const { data: evRow, error: eventError } = await supabase
      .from('source_events')
      .upsert(
        {
          user_id: userId,
          connected_account_id: account.id,
          source_type: 'google_calendar',
          external_event_id: ev.externalId,
          dedupe_key: dedupeKey,
          payload: { summary: ev.summary, start: ev.start, isTestFixture: ev.isTestFixture },
          status: 'processed',
          processed_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,dedupe_key' }
      )
      .select('id')
      .maybeSingle();
    if (eventError) handleDbError(eventError, 'source_event');

    const text = `Event: ${ev.summary}\nStart: ${ev.start}\nEnd: ${ev.end}\nDetails: ${ev.description}`;
    const contentHash = crypto.createHash('sha256').update(text).digest('hex');

    const { data: existingSource, error: existingSourceError } = await supabase.from('source_items')
      .select('id, content_hash, processing_status')
      .eq('user_id', userId)
      .eq('item_type', 'calendar_event')
      .eq('external_id', ev.externalId)
      .maybeSingle();
    if (existingSourceError) handleDbError(existingSourceError, 'source_item');
    const sameContent = existingSource?.content_hash === contentHash;

    const { data: sourceItem, error: upsertErr } = await supabase.from('source_items').upsert(
      {
        user_id: userId,
        source_event_id: (evRow as { id?: string } | null)?.id ?? null,
        connected_account_id: account.id,
        item_type: 'calendar_event',
        external_id: ev.externalId,
        title: ev.summary,
        extracted_text: text,
        metadata: {
          start: ev.start,
          end: ev.end,
          isTestFixture: ev.isTestFixture,
        },
        content_hash: contentHash,
        processing_status: sameContent ? existingSource.processing_status : 'extracted',
      },
      { onConflict: 'user_id,item_type,external_id' }
    ).select('id, updated_at').maybeSingle();

    if (upsertErr) handleDbError(upsertErr, 'source_item');
    if (sourceItem?.id) {
      syncedCount += 1;
      if (!sameContent || existingSource?.processing_status !== 'analyzed') {
        await enqueueSourceAnalysis(supabase, userId, String(sourceItem.id), String(sourceItem.updated_at));
      }
    }
  }

  await supabase
    .from('connected_accounts')
    .update({ last_synced_at: new Date().toISOString(), last_error: null })
    .eq('id', account.id)
    .eq('user_id', userId);

  return {
    syncedCount,
    mode: account.status === 'test_mode' ? 'test_mode' : 'live',
  };
}

export async function createCalendarEvent(
  userId: string,
  supabase: SupabaseClient,
  input: { summary: string; start: string; end: string; description: string }
): Promise<{ eventId: string; mode: 'live' | 'test_mode' }> {
  const { data: account, error } = await supabase.from('connected_accounts').select('status')
    .eq('user_id', userId).eq('provider', 'google_calendar').maybeSingle();
  if (error) handleDbError(error, 'connected_accounts');
  if (!account || account.status === 'disconnected') throw new AppError('Google Calendar is not connected', 400, 'INTEGRATION_NOT_CONNECTED');
  if (account.status === 'test_mode') return { eventId: `test-event-${crypto.randomUUID()}`, mode: 'test_mode' };
  const accessToken = await getValidGoogleAccessToken(userId, 'google_calendar');
  const response = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
    method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ summary: input.summary, description: input.description, start: { dateTime: input.start }, end: { dateTime: input.end } }),
  });
  if (!response.ok) throw new AppError(`Calendar event creation failed (${response.status})`, 502, 'CALENDAR_CREATE_FAILED');
  const result = await response.json() as { id?: string };
  if (!result.id) throw new AppError('Calendar did not confirm an event ID', 502, 'CALENDAR_OUTCOME_UNVERIFIED');
  const verification = await fetch(`https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(result.id)}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!verification.ok) throw new AppError('Calendar accepted the event but the outcome could not be verified', 502, 'CALENDAR_OUTCOME_UNVERIFIED');
  const verified = await verification.json() as { id?: string };
  if (verified.id !== result.id) throw new AppError('Calendar returned a mismatched event ID', 502, 'CALENDAR_OUTCOME_UNVERIFIED');
  return { eventId: result.id, mode: 'live' };
}
