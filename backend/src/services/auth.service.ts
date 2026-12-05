import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthResponseData, UserProfile } from '@vikiii/shared';
import {
  createSupabaseUserClient,
  getSupabaseAdminClient,
  getSupabaseAnonClient,
  isSupabaseConfigured,
} from '../config/supabase.js';
import { AppError, ConflictError, UnauthorizedError } from '../utils/errors.js';
import type { LoginInput, RegisterInput } from '../validators/auth.validators.js';
import { ensureAndGetProfile } from './profile.service.js';

function assertAuthClient(): SupabaseClient {
  if (!isSupabaseConfigured()) {
    throw new AppError('Supabase Auth is not configured', 503, 'SERVICE_UNAVAILABLE');
  }
  const client = getSupabaseAnonClient();
  if (!client) {
    throw new AppError('Supabase client unavailable', 503, 'SERVICE_UNAVAILABLE');
  }
  return client;
}

export async function registerUser(input: RegisterInput): Promise<AuthResponseData> {
  const supabase = assertAuthClient();

  const { data, error } = await supabase.auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: {
        full_name: input.fullName ?? '',
        timezone: input.timezone,
      },
    },
  });

  if (error) {
    if (error.message.toLowerCase().includes('already registered')) {
      throw new ConflictError('An account with this email already exists');
    }
    throw new AppError(error.message, error.status ?? 400, 'AUTH_REGISTER_FAILED');
  }

  if (!data.user) {
    throw new AppError('Registration did not return a user record', 500, 'AUTH_REGISTER_FAILED');
  }

  let profile: UserProfile | null = null;
  if (data.session?.access_token) {
    const userClient = createSupabaseUserClient(data.session.access_token);
    if (userClient) {
      try {
        profile = await ensureAndGetProfile(
          data.user.id,
          data.user.email ?? input.email,
          userClient,
          { fullName: input.fullName, timezone: input.timezone }
        );
      } catch (err) {
        // Allow auth registration result to surface if DB migrations are pending
        if (!(err instanceof AppError && err.code === 'DATABASE_NOT_INITIALIZED')) {
          throw err;
        }
      }
    }
  }

  return {
    user: {
      id: data.user.id,
      email: data.user.email ?? input.email,
    },
    profile,
    session: data.session
      ? {
          accessToken: data.session.access_token,
          refreshToken: data.session.refresh_token,
          expiresAt: data.session.expires_at,
        }
      : null,
    requiresEmailConfirmation: !data.session,
  };
}

export async function loginUser(input: LoginInput): Promise<AuthResponseData> {
  const supabase = assertAuthClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: input.email,
    password: input.password,
  });

  if (error || !data.user || !data.session) {
    throw new UnauthorizedError(error?.message || 'Invalid email or password');
  }

  const userClient = createSupabaseUserClient(data.session.access_token);
  let profile: UserProfile | null = null;

  if (userClient) {
    try {
      profile = await ensureAndGetProfile(
        data.user.id,
        data.user.email ?? input.email,
        userClient
      );
    } catch (err) {
      if (!(err instanceof AppError && err.code === 'DATABASE_NOT_INITIALIZED')) {
        throw err;
      }
    }
  }

  return {
    user: {
      id: data.user.id,
      email: data.user.email ?? input.email,
    },
    profile,
    session: {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresAt: data.session.expires_at,
    },
    requiresEmailConfirmation: false,
  };
}

export async function logoutUser(accessToken: string): Promise<{ loggedOut: boolean }> {
  const adminClient = getSupabaseAdminClient();
  if (adminClient) {
    await adminClient.auth.admin.signOut(accessToken, 'local').catch(() => undefined);
  }
  return { loggedOut: true };
}
