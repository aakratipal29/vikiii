import type { SupabaseClient } from '@supabase/supabase-js';
import type { MemoryCategory, MemoryItem } from '@vikiii/shared';
import { handleDbError } from '../utils/dbError.js';
import { NotFoundError } from '../utils/errors.js';

function mapMemory(row: Record<string, unknown>): MemoryItem {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    projectId: (row.project_id as string | null) ?? null,
    category: row.category as MemoryCategory,
    key: row.key as string,
    content: (row.content as Record<string, unknown>) ?? {},
    provenance: row.provenance as string,
    confidence: Number(row.confidence),
    isUserConfirmed: Boolean(row.is_user_confirmed),
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export async function listMemories(
  userId: string,
  supabase: SupabaseClient,
  category?: string
): Promise<MemoryItem[]> {
  let query = supabase
    .from('memories')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (category) query = query.eq('category', category);

  const { data, error } = await query;
  if (error) handleDbError(error, 'memory');
  return (data ?? []).map((r) => mapMemory(r as Record<string, unknown>));
}

export async function createMemory(
  userId: string,
  supabase: SupabaseClient,
  input: {
    category: MemoryCategory;
    key: string;
    content: Record<string, unknown>;
    projectId?: string | null;
    isUserConfirmed: boolean;
  }
): Promise<MemoryItem> {
  const { data, error } = await supabase
    .from('memories')
    .insert({
      user_id: userId,
      category: input.category,
      key: input.key,
      content: input.content,
      project_id: input.projectId ?? null,
      provenance: 'user_explicit',
      confidence: 1.0,
      is_user_confirmed: input.isUserConfirmed,
    })
    .select('*')
    .single();
  if (error) handleDbError(error, 'memory');
  const memory = mapMemory(data as Record<string, unknown>);
  const { error: auditError } = await supabase.from('audit_logs').insert({
    user_id: userId, actor: 'user', action: 'memory_created', resource_type: 'memory', resource_id: memory.id,
    details: { category: memory.category, key: memory.key, projectId: memory.projectId },
  });
  if (auditError) handleDbError(auditError, 'audit_log');
  return memory;
}

export async function updateMemory(
  userId: string,
  supabase: SupabaseClient,
  memoryId: string,
  input: Partial<{ key: string; content: Record<string, unknown>; isUserConfirmed: boolean }>
): Promise<MemoryItem> {
  const updates: Record<string, unknown> = {};
  if (input.key !== undefined) updates.key = input.key;
  if (input.content !== undefined) updates.content = input.content;
  if (input.isUserConfirmed !== undefined) updates.is_user_confirmed = input.isUserConfirmed;

  const { data, error } = await supabase
    .from('memories')
    .update(updates)
    .eq('id', memoryId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();
  if (error) handleDbError(error, 'memory');
  if (!data) throw new NotFoundError('Memory not found');
  const memory = mapMemory(data as Record<string, unknown>);
  const { error: auditError } = await supabase.from('audit_logs').insert({
    user_id: userId, actor: 'user', action: 'memory_updated', resource_type: 'memory', resource_id: memory.id,
    details: { category: memory.category, key: memory.key, fields: Object.keys(input) },
  });
  if (auditError) handleDbError(auditError, 'audit_log');
  return memory;
}

export async function deleteMemory(
  userId: string,
  supabase: SupabaseClient,
  memoryId: string
): Promise<void> {
  const { data: existing, error: readError } = await supabase.from('memories').select('id,category,key')
    .eq('id', memoryId).eq('user_id', userId).maybeSingle();
  if (readError) handleDbError(readError, 'memory');
  if (!existing) throw new NotFoundError('Memory not found');
  const { error } = await supabase
    .from('memories')
    .delete()
    .eq('id', memoryId)
    .eq('user_id', userId);
  if (error) handleDbError(error, 'memory');
  const { error: auditError } = await supabase.from('audit_logs').insert({
    user_id: userId, actor: 'user', action: 'memory_deleted', resource_type: 'memory', resource_id: memoryId,
    details: { category: existing.category, key: existing.key },
  });
  if (auditError) handleDbError(auditError, 'audit_log');
}
