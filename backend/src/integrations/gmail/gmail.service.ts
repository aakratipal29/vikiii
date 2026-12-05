import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { handleDbError } from '../../utils/dbError.js';
import { AppError, ForbiddenError } from '../../utils/errors.js';
import { getValidGoogleAccessToken } from '../google/googleOAuth.service.js';
import { enqueueSourceAnalysis } from '../../services/backgroundJobs.service.js';

const LOCAL_TEST_EMAILS = [
  {
    externalId: 'test-email-001',
    subject: 'URGENT: Scholarship & Fellowship Recommendation Confirmation Needed by Dec 15',
    from: 'awards-committee@university-demo.edu',
    date: '2026-12-03T10:15:00Z',
    body:
      'Hello, we noticed your official transcript verification letter is still missing from your application packet. Please reply to confirm your referee contact and submit the signed verification form before December 15, 2026 at 5:00 PM.',
  },
  {
    externalId: 'test-email-002',
    subject: 'Re: Q4 Project Architecture Review — Can you confirm Tuesday 2 PM?',
    from: 'maya.patel@partner-demo.org',
    date: '2026-12-02T14:30:00Z',
    body:
      'Hi! Following up on my earlier email—we still need your reply confirming whether Tuesday Dec 10 at 2:00 PM works for the architecture walkthrough and whether you want us to invite the security lead.',
  },
  {
    externalId: 'test-email-003',
    subject: 'Flight Itinerary & Hotel Check-in Reminder — Bangalore Summit Dec 18',
    from: 'travel-desk@demo-airlines.com',
    date: '2026-12-01T08:00:00Z',
    body:
      'Your outbound flight departs Dec 18 at 07:30 AM. Online check-in opens 24 hours prior. Remember to carry a government-issued photo ID and upload your expense receipt after travel.',
  },
];

function extractHeader(
  headers: Array<{ name?: string; value?: string }> | undefined,
  targetName: string
): string {
  const found = headers?.find((h) => h.name?.toLowerCase() === targetName.toLowerCase());
  return found?.value ?? '';
}

export async function syncGmailMessages(
  userId: string,
  supabase: SupabaseClient
): Promise<{ syncedCount: number; mode: 'live' | 'test_mode' }> {
  const { data: account, error: accErr } = await supabase
    .from('connected_accounts')
    .select('id, status')
    .eq('user_id', userId)
    .eq('provider', 'gmail')
    .maybeSingle();

  if (accErr) handleDbError(accErr, 'connected_accounts');
  if (!account || account.status === 'disconnected') {
    throw new AppError('Gmail is not connected. Connect Gmail or enable Local Test Mode.', 400, 'INTEGRATION_NOT_CONNECTED');
  }

  let messages: Array<{
    externalId: string;
    subject: string;
    from: string;
    date: string;
    body: string;
    isTestFixture: boolean;
  }> = [];

  if (account.status === 'test_mode') {
    messages = LOCAL_TEST_EMAILS.map((m) => ({ ...m, isTestFixture: true }));
  } else {
    const accessToken = await getValidGoogleAccessToken(userId, 'gmail');
    const listResp = await fetch(
      'https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=10&q=newer_than:30d',
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );

    if (!listResp.ok) {
      throw new AppError(`Gmail list request failed (${listResp.status})`, 502, 'GMAIL_SYNC_FAILED');
    }

    const listData = (await listResp.json()) as { messages?: Array<{ id: string }> };
    for (const msgRef of listData.messages ?? []) {
      const msgResp = await fetch(
        `https://gmail.googleapis.com/gmail/v1/users/me/messages/${msgRef.id}?format=metadata&metadataHeaders=Subject&metadataHeaders=From&metadataHeaders=Date`,
        { headers: { Authorization: `Bearer ${accessToken}` } }
      );
      if (!msgResp.ok) continue;
      const msgData = (await msgResp.json()) as {
        id: string;
        snippet?: string;
        payload?: { headers?: Array<{ name?: string; value?: string }> };
      };
      messages.push({
        externalId: msgData.id,
        subject: extractHeader(msgData.payload?.headers, 'Subject') || '(No Subject)',
        from: extractHeader(msgData.payload?.headers, 'From'),
        date: extractHeader(msgData.payload?.headers, 'Date'),
        body: msgData.snippet ?? '',
        isTestFixture: false,
      });
    }
  }

  let syncedCount = 0;
  for (const m of messages) {
    const dedupeKey = `gmail:${m.externalId}`;
    const { data: ev, error: eventError } = await supabase
      .from('source_events')
      .upsert(
        {
          user_id: userId,
          connected_account_id: account.id,
          source_type: 'gmail',
          external_event_id: m.externalId,
          dedupe_key: dedupeKey,
          payload: { subject: m.subject, from: m.from, isTestFixture: m.isTestFixture },
          status: 'processed',
          processed_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,dedupe_key' }
      )
      .select('id')
      .maybeSingle();
    if (eventError) handleDbError(eventError, 'source_event');

    const contentHash = crypto.createHash('sha256').update(`${m.subject}\n${m.body}`).digest('hex');

    const { data: existingSource, error: existingSourceError } = await supabase.from('source_items')
      .select('id, content_hash, processing_status')
      .eq('user_id', userId)
      .eq('item_type', 'email')
      .eq('external_id', m.externalId)
      .maybeSingle();
    if (existingSourceError) handleDbError(existingSourceError, 'source_item');
    const sameContent = existingSource?.content_hash === contentHash;

    const { data: sourceItem, error: upsertErr } = await supabase.from('source_items').upsert(
      {
        user_id: userId,
        source_event_id: (ev as { id?: string } | null)?.id ?? null,
        connected_account_id: account.id,
        item_type: 'email',
        external_id: m.externalId,
        title: m.subject,
        extracted_text: m.body,
        metadata: {
          from: m.from,
          date: m.date,
          isTestFixture: m.isTestFixture,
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

export async function createGmailDraft(
  userId: string,
  supabase: SupabaseClient,
  input: { to: string; subject: string; body: string }
): Promise<{ draftId: string; mode: 'live' | 'test_mode' }> {
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('automation_permissions')
    .eq('id', userId)
    .maybeSingle();

  if (profileError) handleDbError(profileError, 'profile');
  const permissions = profile?.automation_permissions as
    | { allow_email_drafts?: boolean }
    | null
    | undefined;
  if (permissions?.allow_email_drafts === false) {
    throw new ForbiddenError('Email draft creation is disabled in your automation permissions');
  }

  const { data: account, error: accountError } = await supabase
    .from('connected_accounts')
    .select('status')
    .eq('user_id', userId)
    .eq('provider', 'gmail')
    .maybeSingle();

  if (accountError) handleDbError(accountError, 'connected_accounts');

  if (!account || account.status === 'disconnected') {
    throw new AppError('Gmail is not connected', 400, 'INTEGRATION_NOT_CONNECTED');
  }

  if (account.status === 'test_mode') {
    return {
      draftId: `test-draft-${crypto.randomUUID()}`,
      mode: 'test_mode',
    };
  }

  const accessToken = await getValidGoogleAccessToken(userId, 'gmail');
  const rawMessage = [
    `To: ${input.to}`,
    `Subject: ${input.subject}`,
    'Content-Type: text/plain; charset=utf-8',
    '',
    input.body,
  ].join('\r\n');

  const encoded = Buffer.from(rawMessage, 'utf8').toString('base64url');
  const resp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/drafts', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ message: { raw: encoded } }),
  });

  if (!resp.ok) {
    throw new AppError(`Failed to create Gmail draft (${resp.status})`, 502, 'GMAIL_DRAFT_FAILED');
  }

  const data = (await resp.json()) as { id: string };
  return { draftId: data.id, mode: 'live' };
}

export async function sendGmailMessage(
  userId: string,
  supabase: SupabaseClient,
  input: { to: string; subject: string; body: string }
): Promise<{ messageId: string; mode: 'live' | 'test_mode' }> {
  const { data: account, error } = await supabase.from('connected_accounts').select('status')
    .eq('user_id', userId).eq('provider', 'gmail').maybeSingle();
  if (error) handleDbError(error, 'connected_accounts');
  if (!account || account.status === 'disconnected') throw new AppError('Gmail is not connected', 400, 'INTEGRATION_NOT_CONNECTED');
  if (account.status === 'test_mode') return { messageId: `test-message-${crypto.randomUUID()}`, mode: 'test_mode' };
  const accessToken = await getValidGoogleAccessToken(userId, 'gmail');
  const raw = Buffer.from([`To: ${input.to}`, `Subject: ${input.subject}`, 'Content-Type: text/plain; charset=utf-8', '', input.body].join('\r\n'), 'utf8').toString('base64url');
  const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ raw }),
  });
  if (!response.ok) throw new AppError(`Gmail send failed (${response.status}); reconnect Gmail if the send permission was not granted.`, 502, 'GMAIL_SEND_FAILED');
  const result = await response.json() as { id?: string };
  if (!result.id) throw new AppError('Gmail did not confirm a sent message ID', 502, 'GMAIL_OUTCOME_UNVERIFIED');
  const verification = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(result.id)}?format=metadata`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!verification.ok) throw new AppError('Gmail accepted the send but the outcome could not be verified', 502, 'GMAIL_OUTCOME_UNVERIFIED');
  const verified = await verification.json() as { id?: string };
  if (verified.id !== result.id) throw new AppError('Gmail returned a mismatched sent message ID', 502, 'GMAIL_OUTCOME_UNVERIFIED');
  return { messageId: result.id, mode: 'live' };
}
