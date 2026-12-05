import type { SupabaseClient } from '@supabase/supabase-js';
import type { UserProfile } from '@vikiii/shared';
import { AppError } from '../utils/errors.js';
import type { UpdateProfileInput } from '../validators/profile.validators.js';

interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  timezone: string;
  working_hours: UserProfile['workingHours'];
  notification_preferences: UserProfile['notificationPreferences'];
  automation_permissions: UserProfile['automationPermissions'];
  created_at: string;
  updated_at: string;
}

function mapProfileRow(row: ProfileRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    timezone: row.timezone,
    workingHours: row.working_hours,
    notificationPreferences: row.notification_preferences,
    automationPermissions: row.automation_permissions,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function handleProfileDbError(error: { code?: string; message: string }): never {
  if (error.code === '42P01' || error.message.includes('schema cache')) {
    throw new AppError(
      'Database tables are not initialized yet. Run Supabase migrations in backend/supabase/migrations/.',
      503,
      'DATABASE_NOT_INITIALIZED'
    );
  }
  throw new AppError(`Profile database operation failed: ${error.message}`, 500, 'DATABASE_ERROR');
}

export async function ensureAndGetProfile(
  userId: string,
  email: string,
  supabase: SupabaseClient,
  defaults?: { fullName?: string; timezone?: string }
): Promise<UserProfile> {
  const { data: existing, error: selectError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (selectError) {
    handleProfileDbError(selectError);
  }

  if (existing) {
    return mapProfileRow(existing as ProfileRow);
  }

  const { data: created, error: insertError } = await supabase
    .from('profiles')
    .insert({
      id: userId,
      email,
      full_name: defaults?.fullName ?? null,
      timezone: defaults?.timezone ?? 'UTC',
    })
    .select('*')
    .single();

  if (insertError) {
    handleProfileDbError(insertError);
  }

  return mapProfileRow(created as ProfileRow);
}

export async function updateUserProfile(
  userId: string,
  email: string,
  supabase: SupabaseClient,
  input: UpdateProfileInput
): Promise<UserProfile> {
  await ensureAndGetProfile(userId, email, supabase);

  const updates: Record<string, unknown> = {};
  if (input.fullName !== undefined) updates.full_name = input.fullName;
  if (input.timezone !== undefined) updates.timezone = input.timezone;
  if (input.workingHours !== undefined) updates.working_hours = input.workingHours;
  if (input.notificationPreferences !== undefined) {
    updates.notification_preferences = input.notificationPreferences;
  }
  if (input.automationPermissions !== undefined) {
    updates.automation_permissions = input.automationPermissions;
  }

  if (Object.keys(updates).length === 0) {
    return ensureAndGetProfile(userId, email, supabase);
  }

  const { data, error } = await supabase
    .from('profiles')
    .update(updates)
    .eq('id', userId)
    .select('*')
    .single();

  if (error) {
    handleProfileDbError(error);
  }

  return mapProfileRow(data as ProfileRow);
}
