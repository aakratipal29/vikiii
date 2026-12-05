import crypto from 'node:crypto';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockFrom = vi.fn();

vi.mock('../src/config/supabase.js', () => ({
  isSupabaseConfigured: () => true,
  isSupabaseAdminConfigured: () => true,
  getSupabaseAdminClient: () => ({
    auth: { getUser: mockGetUser, admin: { signOut: vi.fn() } },
  }),
  getSupabaseAnonClient: () => ({
    auth: { getUser: mockGetUser },
  }),
  createSupabaseUserClient: () => ({
    from: mockFrom,
  }),
}));

import { createApp } from '../src/app.js';
import {
  sanitizeFilename,
  validateUploadedFile,
} from '../src/integrations/storage/storage.service.js';
import { createGmailDraft } from '../src/integrations/gmail/gmail.service.js';
import {
  decryptSecret,
  encryptSecret,
  signOAuthState,
  verifyOAuthState,
} from '../src/utils/crypto.js';

describe('Phase 4 Crypto, File Upload Validation & OAuth State Security', () => {
  const testHexKey = crypto.randomBytes(32).toString('hex');
  const app = createApp();

  it('encrypts and decrypts secrets cleanly with AES-256-GCM', () => {
    const encrypted = encryptSecret('ya29.super-secret-oauth-token', testHexKey);
    expect(encrypted).not.toContain('ya29.super-secret-oauth-token');
    expect(decryptSecret(encrypted, testHexKey)).toBe('ya29.super-secret-oauth-token');
  });

  it('signs and verifies OAuth state and rejects tampered state', () => {
    const state = signOAuthState({ userId: 'user-123', provider: 'gmail' }, testHexKey);
    const verified = verifyOAuthState(state, testHexKey);
    expect(verified.userId).toBe('user-123');
    expect(verified.provider).toBe('gmail');

    const tampered = `${state.slice(0, -2)}xx`;
    expect(() => verifyOAuthState(tampered, testHexKey)).toThrow(/signature/i);
  });

  it('sanitizes filenames and blocks disallowed file types or empty files', () => {
    expect(sanitizeFilename('../../etc/passwd.pdf')).toBe('passwd.pdf');

    expect(() =>
      validateUploadedFile({
        originalname: 'payload.exe',
        mimetype: 'application/x-msdownload',
        size: 128,
        buffer: Buffer.from('MZ'),
      })
    ).toThrow(/Unsupported file type/);

    expect(() =>
      validateUploadedFile({
        originalname: 'empty.pdf',
        mimetype: 'application/pdf',
        size: 0,
        buffer: Buffer.alloc(0),
      })
    ).toThrow(/empty/i);
  });

  it('rejects document upload with disallowed file extension via API', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'user-1', email: 'u@example.com' } },
      error: null,
    });

    const res = await request(app)
      .post('/api/v1/documents/upload')
      .set('Authorization', 'Bearer token-1')
      .attach('file', Buffer.from('script'), {
        filename: 'evil.sh',
        contentType: 'application/x-sh',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects OAuth callback missing code or state', async () => {
    const res = await request(app).get('/api/v1/integrations/google/callback');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks Gmail draft creation when the user permission is disabled', async () => {
    mockFrom.mockClear();
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      maybeSingle: vi.fn(),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.maybeSingle.mockResolvedValue({
      data: { automation_permissions: { allow_email_drafts: false } },
      error: null,
    });
    mockFrom.mockReturnValue(query);

    await expect(
      createGmailDraft('user-1', { from: mockFrom } as never, {
        to: 'person@example.com',
        subject: 'Hello',
        body: 'Draft body',
      })
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    expect(mockFrom).toHaveBeenCalledTimes(1);
    expect(mockFrom).toHaveBeenCalledWith('profiles');
  });

  it('creates a labeled Gmail draft fixture in Local Test Mode', async () => {
    mockFrom.mockClear();
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'user-1', email: 'u@example.com' } },
      error: null,
    });
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      maybeSingle: vi.fn(),
    };
    query.select.mockReturnValue(query);
    query.eq.mockReturnValue(query);
    query.maybeSingle
      .mockResolvedValueOnce({
        data: { automation_permissions: { allow_email_drafts: true } },
        error: null,
      })
      .mockResolvedValueOnce({ data: { status: 'test_mode' }, error: null });
    mockFrom.mockReturnValue(query);

    const res = await request(app)
      .post('/api/v1/integrations/gmail/drafts')
      .set('Authorization', 'Bearer token-1')
      .send({ to: 'person@example.com', subject: 'Hello', body: 'Draft body' });

    expect(res.status).toBe(201);
    expect(res.body.data.mode).toBe('test_mode');
    expect(res.body.data.draftId).toMatch(/^test-draft-/);
  });
});
