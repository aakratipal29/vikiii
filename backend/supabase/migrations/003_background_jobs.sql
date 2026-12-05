-- Vikiii Phase 8: persistent background jobs, retries, and atomic worker claims.

CREATE TABLE IF NOT EXISTS public.background_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  job_type TEXT NOT NULL CHECK (job_type IN (
    'analyze_source_item', 'sync_provider', 'automation_run', 'reconcile_user'
  )),
  dedupe_key TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'processing', 'succeeded', 'dead')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locked_at TIMESTAMPTZ,
  worker_id TEXT,
  last_error TEXT,
  result_payload JSONB,
  finished_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_background_jobs_ready
  ON public.background_jobs(status, run_at, created_at);
CREATE INDEX IF NOT EXISTS idx_background_jobs_user
  ON public.background_jobs(user_id, created_at DESC);

ALTER TABLE public.workflow_executions
  ADD COLUMN IF NOT EXISTS source_job_id UUID REFERENCES public.background_jobs(id) ON DELETE SET NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_workflow_executions_source_job
  ON public.workflow_executions(source_job_id)
  WHERE source_job_id IS NOT NULL;

ALTER TABLE public.background_jobs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "background_jobs_insert_own" ON public.background_jobs;
CREATE POLICY "background_jobs_insert_own" ON public.background_jobs
  FOR INSERT WITH CHECK (auth.uid() = user_id);

REVOKE ALL ON public.background_jobs FROM anon, authenticated;
GRANT INSERT ON public.background_jobs TO authenticated;
GRANT ALL ON public.background_jobs TO service_role;

CREATE OR REPLACE FUNCTION public.claim_background_jobs(p_worker_id TEXT, p_batch_size INTEGER DEFAULT 10)
RETURNS SETOF public.background_jobs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'service_role required to claim background jobs';
  END IF;

  UPDATE public.background_jobs
  SET status = 'dead',
      last_error = COALESCE(last_error, 'Job lease expired after its retry limit.'),
      locked_at = NULL,
      worker_id = NULL,
      finished_at = NOW(),
      updated_at = NOW()
  WHERE status = 'processing'
    AND locked_at < NOW() - INTERVAL '5 minutes'
    AND attempts >= max_attempts;

  RETURN QUERY
  WITH claimable AS (
    SELECT id
    FROM public.background_jobs
    WHERE attempts < max_attempts
      AND (
        (status = 'queued' AND run_at <= NOW())
        OR (status = 'processing' AND locked_at < NOW() - INTERVAL '5 minutes')
      )
    ORDER BY run_at ASC, created_at ASC
    FOR UPDATE SKIP LOCKED
    LIMIT LEAST(GREATEST(COALESCE(p_batch_size, 10), 1), 50)
  )
  UPDATE public.background_jobs AS job
  SET status = 'processing',
      attempts = job.attempts + 1,
      locked_at = NOW(),
      worker_id = p_worker_id,
      updated_at = NOW()
  FROM claimable
  WHERE job.id = claimable.id
  RETURNING job.*;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_background_jobs(TEXT, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_background_jobs(TEXT, INTEGER) TO service_role;
