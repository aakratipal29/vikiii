import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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

describe('Phase 3 Workspace REST APIs & Backend Approval Enforcement', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('requires authentication across all workspace endpoints', async () => {
    const endpoints = [
      '/api/v1/tasks',
      '/api/v1/projects',
      '/api/v1/discoveries',
      '/api/v1/automations',
      '/api/v1/approvals',
      '/api/v1/memories',
      '/api/v1/documents',
      '/api/v1/notes',
      '/api/v1/workflows',
      '/api/v1/events/stream?workflowId=00000000-0000-4000-8000-000000000001',
      '/api/v1/analytics/summary',
      '/api/v1/integrations',
    ];

    for (const path of endpoints) {
      const res = await request(app).get(path);
      expect(res.status).toBe(401);
    }
  });

  it('validates task creation payloads with Zod', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'user-1', email: 'u@example.com' } },
      error: null,
    });

    const res = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', 'Bearer token-1')
      .send({ title: '' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('enforces backend approval state and prevents re-deciding non-pending approvals', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'user-1', email: 'u@example.com' } },
      error: null,
    });

    const maybeSingle = vi.fn().mockResolvedValue({
      data: { id: 'app-1', status: 'rejected', action_type: 'send_email' },
      error: null,
    });
    const eqUser = vi.fn().mockReturnValue({ maybeSingle });
    const eqId = vi.fn().mockReturnValue({ eq: eqUser });
    const select = vi.fn().mockReturnValue({ eq: eqId });
    mockFrom.mockReturnValue({ select });

    const res = await request(app)
      .post('/api/v1/approvals/app-1/approve')
      .set('Authorization', 'Bearer token-1')
      .send({});

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('requests only safe columns from connected_accounts (never encrypted tokens)', async () => {
    mockGetUser.mockResolvedValueOnce({
      data: { user: { id: 'user-1', email: 'u@example.com' } },
      error: null,
    });

    const order = vi.fn().mockResolvedValue({ data: [], error: null });
    const eq = vi.fn().mockReturnValue({ order });
    const select = vi.fn().mockReturnValue({ eq });
    mockFrom.mockReturnValue({ select });

    const res = await request(app)
      .get('/api/v1/integrations')
      .set('Authorization', 'Bearer token-1');

    expect(res.status).toBe(200);
    const selectArg = select.mock.calls[0]?.[0] as string;
    expect(selectArg).not.toContain('encrypted_access_token');
    expect(selectArg).not.toContain('encrypted_refresh_token');
  });
});
