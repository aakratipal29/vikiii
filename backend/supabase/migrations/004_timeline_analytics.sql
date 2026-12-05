-- Vikiii Phase 10: idempotent time-savings rows used by workflow analytics.
ALTER TABLE public.time_savings ADD COLUMN IF NOT EXISTS dedupe_key TEXT;

UPDATE public.time_savings
SET dedupe_key = 'legacy:' || id::TEXT
WHERE dedupe_key IS NULL;

ALTER TABLE public.time_savings ALTER COLUMN dedupe_key SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_time_savings_dedupe_key
  ON public.time_savings(dedupe_key);
