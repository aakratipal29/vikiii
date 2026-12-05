import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SourceItem } from '@vikiii/shared';
import { handleDbError } from '../utils/dbError.js';
import { NotFoundError } from '../utils/errors.js';

function mapSourceItem(row: Record<string, unknown>): SourceItem {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    itemType: row.item_type as SourceItem['itemType'],
    title: row.title as string,
    mimeType: (row.mime_type as string | null) ?? null,
    fileSizeBytes: (row.file_size_bytes as number | null) ?? null,
    extractedText: (row.extracted_text as string | null) ?? null,
    summary: (row.summary as string | null) ?? null,
    metadata: (row.metadata as Record<string, unknown>) ?? {},
    processingStatus: row.processing_status as SourceItem['processingStatus'],
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export async function listSourceItems(
  userId: string,
  supabase: SupabaseClient,
  itemType?: string,
  search?: string
): Promise<SourceItem[]> {
  let query = supabase
    .from('source_items')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });

  if (itemType) query = query.eq('item_type', itemType);
  if (search) query = query.ilike('title', `%${search}%`);

  const { data, error } = await query;
  if (error) handleDbError(error, 'source_item');
  return (data ?? []).map((r) => mapSourceItem(r as Record<string, unknown>));
}

export async function createNote(
  userId: string,
  supabase: SupabaseClient,
  input: { title: string; content: string }
): Promise<SourceItem> {
  const hash = crypto.createHash('sha256').update(input.content).digest('hex');

  const { data, error } = await supabase
    .from('source_items')
    .insert({
      user_id: userId,
      item_type: 'note',
      title: input.title,
      mime_type: 'text/plain',
      extracted_text: input.content,
      content_hash: hash,
      processing_status: 'extracted',
    })
    .select('*')
    .single();
  if (error) handleDbError(error, 'note');
  return mapSourceItem(data as Record<string, unknown>);
}

export async function updateNote(
  userId: string,
  supabase: SupabaseClient,
  noteId: string,
  input: Partial<{ title: string; content: string }>
): Promise<SourceItem> {
  const updates: Record<string, unknown> = {};
  updates.processing_status = 'extracted';
  if (input.title !== undefined) updates.title = input.title;
  if (input.content !== undefined) {
    updates.extracted_text = input.content;
    updates.content_hash = crypto.createHash('sha256').update(input.content).digest('hex');
  }

  const { data, error } = await supabase
    .from('source_items')
    .update(updates)
    .eq('id', noteId)
    .eq('user_id', userId)
    .eq('item_type', 'note')
    .select('*')
    .maybeSingle();
  if (error) handleDbError(error, 'note');
  if (!data) throw new NotFoundError('Note not found');
  return mapSourceItem(data as Record<string, unknown>);
}

export async function deleteSourceItem(
  userId: string,
  supabase: SupabaseClient,
  itemId: string
): Promise<void> {
  const { error } = await supabase
    .from('source_items')
    .delete()
    .eq('id', itemId)
    .eq('user_id', userId);
  if (error) handleDbError(error, 'source_item');
}
