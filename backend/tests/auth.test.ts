import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockSignUp = vi.fn();
const mockSignInWithPassword = vi.fn();
const mockFrom = vi.fn();

vi.mock('../src/config/supabase.js', () => ({
  isSupabaseConfigured: () => true,
  isSupabaseAdminConfigured: () => true,
  getSupabaseAdminClient: () => ({
    auth: {
      getUser: mockGetUser,
      admin: { signOut: vi.fn().mockResolvedValue({ error: null }) },
    },
  }),
  getSupabaseAnonClient: () => ({
    auth: {
      getUser: mockGetUser,
      signUp: mockSignUp,
      signInWithPassword: mockSignInWithPassword,
    },
  }),
  createSupabaseUserClient: (token: string) => ({
    __token: token,
    from: mockFrom,
  }),
}));

import { createApp } from '../src/app.js';

describe('Phase 2 Auth, JWT Verification & User Isolation', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects requests to protected routes without a Bearer token', async () => {
    const res = await request(app).get('/api/v1/profile');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('rejects invalid or expired Supabase JWT tokens', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: null },
      error: { message: 'JWT expired' },
    });

    const res = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid-jwt-token');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('derives user identity exclusively from verified JWT and rejects unknown body fields on PATCH /profile', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-a-uuid', email: 'a@example.com' } },
      error: null,
    });

    const res = await request(app)
      .patch('/api/v1/profile')
      .set('Authorization', 'Bearer valid-token-a')
      .send({
        id: 'user-b-uuid',
        timezone: 'America/New_York',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('queries profiles strictly scoped to verified user ID using user-token client', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'user-a-uuid', email: 'a@example.com' } },
      error: null,
    });

    const maybeSingle = vi.fn().mockResolvedValue({
      data: {
        id: 'user-a-uuid',
        email: 'a@example.com',
        full_name: 'Alice',
        timezone: 'Asia/Kolkata',
        working_hours: { start: '09:00', end: '17:00' },
        notification_preferences: { email_digest: true, approval_alerts: true },
        automation_permissions: {
          allow_internal_tasks: true,
          allow_internal_reminders: true,
          allow_email_drafts: true,
          require_approval_external_writes: true,
        },
        created_at: '2026-12-05T10:00:00.000Z',
        updated_at: '2026-12-05T10:00:00.000Z',
      },
      error: null,
    });
    const eq = vi.fn().mockReturnValue({ maybeSingle });
    const select = vi.fn().mockReturnValue({ eq });
    mockFrom.mockReturnValue({ select });

    const res = await request(app)
      .get('/api/v1/profile')
      .set('Authorization', 'Bearer token-user-a');

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe('user-a-uuid');
    expect(eq).toHaveBeenCalledWith('id', 'user-a-uuid');
  });

  it('validates registration & login payloads with Zod', async () => {
    const badRegister = await request(app)
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: '123' });

    expect(badRegister.status).toBe(400);
    expect(badRegister.body.error.code).toBe('VALIDATION_ERROR');

    const badLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'a@example.com', password: '' });

    expect(badLogin.status).toBe(400);
    expect(badLogin.body.error.code).toBe('VALIDATION_ERROR');
  });
});
