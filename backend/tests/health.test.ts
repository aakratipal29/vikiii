import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';

describe('Backend Foundation — Health, Error Handling & Env Validation', () => {
  const app = createApp();

  it('GET /api/v1/health returns service status and integration flags without secrets', async () => {
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.service).toBe('vikiii-backend');
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.integrations).toEqual({
      supabaseConfigured: expect.any(Boolean),
      geminiConfigured: expect.any(Boolean),
      googleOAuthConfigured: expect.any(Boolean),
      webSearchConfigured: expect.any(Boolean),
      redisConfigured: expect.any(Boolean),
      backgroundWorkerConfigured: expect.any(Boolean),
    });
    expect(res.body.meta.requestId).toBeTruthy();
  });

  it('allows dev loopback origins on Vite fallback ports, but not arbitrary sites', async () => {
    const localhost = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:5173');
    const fallbackPort = await request(app).get('/api/v1/health').set('Origin', 'http://localhost:5174');
    const loopbackIp = await request(app).get('/api/v1/health').set('Origin', 'http://127.0.0.1:5190');
    const lookalike = await request(app).get('/api/v1/health').set('Origin', 'http://localhost.attacker.example:5174');
    const otherSite = await request(app).get('/api/v1/health').set('Origin', 'https://example.com');

    expect(localhost.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(fallbackPort.headers['access-control-allow-origin']).toBe('http://localhost:5174');
    expect(loopbackIp.headers['access-control-allow-origin']).toBe('http://127.0.0.1:5190');
    expect(lookalike.headers['access-control-allow-origin']).toBeUndefined();
    expect(otherSite.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns standardized 404 JSON envelope for unknown routes', async () => {
    const res = await request(app).get('/api/v1/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.stack).toBeUndefined();
  });

  it('returns 400 INVALID_JSON when request body is malformed JSON', async () => {
    const res = await request(app)
      .post('/api/v1/health')
      .set('Content-Type', 'application/json')
      .send('{bad-json');

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('rejects invalid SUPABASE_URL via Zod env validation', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'test',
        PORT: '5000',
        FRONTEND_URL: 'http://localhost:5173',
        BACKEND_URL: 'http://localhost:5000',
        SUPABASE_URL: 'not-a-valid-url',
      })
    ).toThrow(/SUPABASE_URL/);
  });
});
