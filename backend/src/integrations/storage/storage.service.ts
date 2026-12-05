import crypto from 'node:crypto';
import path from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { SourceItem } from '@vikiii/shared';
import { handleDbError } from '../../utils/dbError.js';
import { NotFoundError, ValidationError } from '../../utils/errors.js';

export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const ALLOWED_DOCUMENT_MIME_TYPES = new Set([
  'application/pdf',
  'text/plain',
  'text/markdown',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const ALLOWED_EXTENSIONS = new Set(['.pdf', '.txt', '.md', '.docx']);

export function sanitizeFilename(originalName: string): string {
  const base = path.basename(originalName).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.slice(0, 120) || 'document';
}

export function validateUploadedFile(file: {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}): void {
  if (!file || !file.buffer || file.size === 0) {
    throw new ValidationError('Uploaded file is empty');
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new ValidationError('File exceeds the 10 MB maximum upload limit');
  }
  const ext = path.extname(file.originalname).toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_DOCUMENT_MIME_TYPES.has(file.mimetype)) {
    throw new ValidationError(
      'Unsupported file type. Allowed formats: PDF, TXT, Markdown (.md), DOCX.'
    );
  }
}

export async function uploadDocumentToStorage(
  userId: string,
  supabase: SupabaseClient,
  file: {
    originalname: string;
    mimetype: string;
    size: number;
    buffer: Buffer;
  }
): Promise<{ item: SourceItem; deduplicated: boolean }> {
  validateUploadedFile(file);

  const contentHash = crypto.createHash('sha256').update(file.buffer).digest('hex');
  const safeName = sanitizeFilename(file.originalname);

  // Deduplicate identical file content for the same user
  const { data: existing, error: existingErr } = await supabase
    .from('source_items')
    .select('*')
    .eq('user_id', userId)
    .eq('item_type', 'document')
    .eq('content_hash', contentHash)
    .maybeSingle();

  if (existingErr) handleDbError(existingErr, 'source_item');

  if (existing) {
    return {
      deduplicated: true,
      item: {
        id: existing.id as string,
        userId: existing.user_id as string,
        itemType: existing.item_type as SourceItem['itemType'],
        title: existing.title as string,
        mimeType: (existing.mime_type as string | null) ?? null,
        fileSizeBytes: (existing.file_size_bytes as number | null) ?? null,
        extractedText: (existing.extracted_text as string | null) ?? null,
        summary: (existing.summary as string | null) ?? null,
        metadata: (existing.metadata as Record<string, unknown>) ?? {},
        processingStatus: existing.processing_status as SourceItem['processingStatus'],
        createdAt: existing.created_at as string,
        updatedAt: existing.updated_at as string,
      },
    };
  }

  const storagePath = `${userId}/${crypto.randomUUID()}-${safeName}`;
  const { error: uploadError } = await supabase.storage
    .from('user-documents')
    .upload(storagePath, file.buffer, {
      contentType: file.mimetype,
      upsert: false,
    });

  if (uploadError) {
    handleDbError({ message: uploadError.message }, 'storage_upload');
  }

  // Record deduplicated source event
  const dedupeKey = `file_upload:${contentHash}`;
  const { data: eventRow } = await supabase
    .from('source_events')
    .upsert(
      {
        user_id: userId,
        source_type: 'file_upload',
        dedupe_key: dedupeKey,
        payload: { filename: safeName, mimeType: file.mimetype, sizeBytes: file.size },
        status: 'pending',
      },
      { onConflict: 'user_id,dedupe_key' }
    )
    .select('id')
    .maybeSingle();

  const isPlainText = file.mimetype === 'text/plain' || file.mimetype === 'text/markdown';
  const initialText = isPlainText ? file.buffer.toString('utf8') : null;

  const { data: created, error: insertError } = await supabase
    .from('source_items')
    .insert({
      user_id: userId,
      source_event_id: (eventRow as { id?: string } | null)?.id ?? null,
      item_type: 'document',
      title: safeName,
      storage_path: storagePath,
      mime_type: file.mimetype,
      file_size_bytes: file.size,
      extracted_text: initialText,
      metadata: { originalName: file.originalname, storageBucket: 'user-documents' },
      content_hash: contentHash,
      processing_status: isPlainText ? 'extracted' : 'pending',
    })
    .select('*')
    .single();

  if (insertError) handleDbError(insertError, 'source_item');

  return {
    deduplicated: false,
    item: {
      id: created.id as string,
      userId: created.user_id as string,
      itemType: created.item_type as SourceItem['itemType'],
      title: created.title as string,
      mimeType: (created.mime_type as string | null) ?? null,
      fileSizeBytes: (created.file_size_bytes as number | null) ?? null,
      extractedText: (created.extracted_text as string | null) ?? null,
      summary: (created.summary as string | null) ?? null,
      metadata: (created.metadata as Record<string, unknown>) ?? {},
      processingStatus: created.processing_status as SourceItem['processingStatus'],
      createdAt: created.created_at as string,
      updatedAt: created.updated_at as string,
    },
  };
}

export async function getSignedDocumentUrl(
  userId: string,
  supabase: SupabaseClient,
  itemId: string
): Promise<{ signedUrl: string; expiresInSeconds: number }> {
  const { data: item, error } = await supabase
    .from('source_items')
    .select('storage_path')
    .eq('id', itemId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error) handleDbError(error, 'source_item');
  if (!item || !item.storage_path) {
    throw new NotFoundError('Uploaded document file not found');
  }

  const expiresInSeconds = 120;
  const { data: urlData, error: urlErr } = await supabase.storage
    .from('user-documents')
    .createSignedUrl(item.storage_path as string, expiresInSeconds);

  if (urlErr || !urlData?.signedUrl) {
    handleDbError({ message: urlErr?.message || 'Unable to generate signed URL' }, 'storage');
  }

  return { signedUrl: urlData.signedUrl, expiresInSeconds };
}
