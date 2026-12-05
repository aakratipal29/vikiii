import { describe, expect, it, vi } from 'vitest';
import { enqueueSourceAnalysis } from '../src/services/backgroundJobs.service.js';
import { nextCronAt } from '../src/utils/cron.js';

describe('Phase 8 background job scheduling', () => {
  it('calculates the next UTC occurrence for standard five-field cron expressions', () => {
    expect(nextCronAt('0 8 * * *', new Date('2026-12-05T08:00:00.000Z')).toISOString())
      .toBe('2026-12-06T08:00:00.000Z');
    expect(nextCronAt('*/15 9-10 * * 1-5', new Date('2026-12-07T08:59:00.000Z')).toISOString())
      .toBe('2026-12-07T09:00:00.000Z');
    expect(nextCronAt('0 8 1/2 * *', new Date('2026-12-05T08:00:00.000Z')).toISOString())
      .toBe('2026-12-07T08:00:00.000Z');
  });

  it('rejects malformed and out-of-range cron values', () => {
    expect(() => nextCronAt('0 25 * * *')).toThrow(/out of range/i);
    expect(() => nextCronAt('0 8 * *')).toThrow(/five-field/i);
  });

  it('enqueues source analysis with a stable revision-scoped dedupe key', async () => {
    const insert = vi.fn().mockResolvedValue({ error: null });
    const supabase = { from: vi.fn(() => ({ insert })) };
    await enqueueSourceAnalysis(supabase as never, 'user-1', 'source-1', 'revision-abc');

    expect(supabase.from).toHaveBeenCalledWith('background_jobs');
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
      user_id: 'user-1',
      job_type: 'analyze_source_item',
      dedupe_key: 'analyze:source-1:revision-abc',
      payload: { sourceItemId: 'source-1' },
      status: 'queued',
      max_attempts: 5,
    }));
  });

  it('treats a duplicate queue insert as an idempotent no-op', async () => {
    const insert = vi.fn().mockResolvedValue({ error: { code: '23505', message: 'duplicate key' } });
    const supabase = { from: vi.fn(() => ({ insert })) };
    await expect(enqueueSourceAnalysis(supabase as never, 'user-1', 'source-1', 'revision-abc')).resolves.toBeUndefined();
  });
});
