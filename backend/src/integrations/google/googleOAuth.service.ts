import { env } from '../../config/env.js';
import { getSupabaseAdminClient } from '../../config/supabase.js';
import {
  decryptSecret,
  encryptSecret,
  signOAuthState,
  verifyOAuthState,
} from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';

export type GoogleProvider = 'gmail' | 'google_calendar';

const GOOGLE_SCOPES: Record<GoogleProvider, string[]> = {
  gmail: [
    'https://www.googleapis.com/auth/gmail.readonly',
    'https://www.googleapis.com/auth/gmail.compose',
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/userinfo.email',
  ],
  google_calendar: [
    'https://www.googleapis.com/auth/calendar.readonly',
    'https://www.googleapis.com/auth/calendar.events',
    'https://www.googleapis.com/auth/userinfo.email',
  ],
};

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.GOOGLE_REDIRECT_URI);
}

export function buildGoogleOAuthUrl(userId: string, provider: GoogleProvider): string {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError(
      'Google OAuth is not configured on the server (missing GOOGLE_CLIENT_ID/SECRET). Use Local Test Mode or configure Google Cloud credentials.',
      503,
      'GOOGLE_OAUTH_NOT_CONFIGURED'
    );
  }

  const state = signOAuthState({ userId, provider });
  const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  url.searchParams.set('client_id', env.GOOGLE_CLIENT_ID!);
  url.searchParams.set('redirect_uri', env.GOOGLE_REDIRECT_URI!);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', GOOGLE_SCOPES[provider].join(' '));
  url.searchParams.set('access_type', 'offline');
  url.searchParams.set('prompt', 'consent');
  url.searchParams.set('state', state);
  return url.toString();
}

export async function handleGoogleOAuthCallback(
  code: string,
  stateToken: string
): Promise<{ userId: string; provider: GoogleProvider; email: string | null }> {
  if (!isGoogleOAuthConfigured()) {
    throw new AppError('Google OAuth is not configured', 503, 'GOOGLE_OAUTH_NOT_CONFIGURED');
  }

  const state = verifyOAuthState(stateToken);
  const admin = getSupabaseAdminClient();
  if (!admin) {
    throw new AppError('Supabase admin client unavailable', 503, 'SERVICE_UNAVAILABLE');
  }

  const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: env.GOOGLE_REDIRECT_URI!,
      grant_type: 'authorization_code',
    }),
  });

  if (!tokenResp.ok) {
    const body = await tokenResp.text();
    throw new AppError(`Google token exchange failed: ${body}`, 400, 'OAUTH_EXCHANGE_FAILED');
  }

  const tokens = (await tokenResp.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };

  let accountEmail: string | null = null;
  const userInfoResp = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokens.access_token}` },
  });
  if (userInfoResp.ok) {
    const info = (await userInfoResp.json()) as { email?: string };
    accountEmail = info.email ?? null;
  }

  const expiresAt = tokens.expires_in
    ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
    : null;

  const { error } = await admin.from('connected_accounts').upsert(
    {
      user_id: state.userId,
      provider: state.provider,
      provider_account_email: accountEmail,
      status: 'connected',
      scopes: tokens.scope ? tokens.scope.split(' ') : GOOGLE_SCOPES[state.provider],
      encrypted_access_token: encryptSecret(tokens.access_token),
      ...(tokens.refresh_token
        ? { encrypted_refresh_token: encryptSecret(tokens.refresh_token) }
        : {}),
      token_expires_at: expiresAt,
      last_error: null,
    },
    { onConflict: 'user_id,provider' }
  );

  if (error) {
    throw new AppError(`Failed to save connected account: ${error.message}`, 500, 'DATABASE_ERROR');
  }

  return { userId: state.userId, provider: state.provider, email: accountEmail };
}

export async function getValidGoogleAccessToken(
  userId: string,
  provider: GoogleProvider
): Promise<string> {
  const admin = getSupabaseAdminClient();
  if (!admin) {
    throw new AppError('Supabase admin client unavailable', 503, 'SERVICE_UNAVAILABLE');
  }

  const { data: account, error } = await admin
    .from('connected_accounts')
    .select('*')
    .eq('user_id', userId)
    .eq('provider', provider)
    .maybeSingle();

  if (error || !account) {
    throw new AppError(`${provider} account is not connected`, 400, 'INTEGRATION_NOT_CONNECTED');
  }

  if (account.status !== 'connected' || !account.encrypted_access_token) {
    throw new AppError(
      `${provider} requires reconnection`,
      401,
      'OAUTH_RECONNECT_REQUIRED'
    );
  }

  const expiresAt = account.token_expires_at ? Date.parse(account.token_expires_at as string) : 0;
  const isExpiringSoon = expiresAt > 0 && expiresAt - Date.now() < 60_000;

  if (!isExpiringSoon) {
    return decryptSecret(account.encrypted_access_token as string);
  }

  if (!account.encrypted_refresh_token || !isGoogleOAuthConfigured()) {
    await admin
      .from('connected_accounts')
      .update({ status: 'needs_reconnect', last_error: 'Access token expired without refresh token' })
      .eq('id', account.id);
    throw new AppError(`${provider} authorization expired; please reconnect.`, 401, 'OAUTH_RECONNECT_REQUIRED');
  }

  const refreshToken = decryptSecret(account.encrypted_refresh_token as string);
  const refreshResp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID!,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!refreshResp.ok) {
    await admin
      .from('connected_accounts')
      .update({ status: 'needs_reconnect', last_error: 'OAuth refresh failed (invalid_grant)' })
      .eq('id', account.id);
    throw new AppError(`${provider} authorization expired; please reconnect.`, 401, 'OAUTH_RECONNECT_REQUIRED');
  }

  const refreshed = (await refreshResp.json()) as { access_token: string; expires_in?: number };
  const nextExpiresAt = refreshed.expires_in
    ? new Date(Date.now() + refreshed.expires_in * 1000).toISOString()
    : null;

  await admin
    .from('connected_accounts')
    .update({
      encrypted_access_token: encryptSecret(refreshed.access_token),
      token_expires_at: nextExpiresAt,
      last_error: null,
    })
    .eq('id', account.id);

  return refreshed.access_token;
}
