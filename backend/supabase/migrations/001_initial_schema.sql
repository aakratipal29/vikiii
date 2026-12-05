-- ============================================================================
-- Vikiii Phase 2 Migration 001: Core 15-Table Schema, FKs, Indexes & Triggers
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  working_hours JSONB NOT NULL DEFAULT '{"start":"09:00","end":"17:00"}'::jsonb,
  notification_preferences JSONB NOT NULL DEFAULT '{"email_digest":true,"approval_alerts":true}'::jsonb,
  automation_permissions JSONB NOT NULL DEFAULT '{"allow_internal_tasks":true,"allow_internal_reminders":true,"allow_email_drafts":true,"require_approval_external_writes":true}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. connected_accounts
CREATE TABLE IF NOT EXISTS public.connected_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider TEXT NOT NULL CHECK (provider IN ('gmail', 'google_calendar', 'local_files', 'notes', 'web_research')),
  provider_account_email TEXT,
  status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('connected', 'needs_reconnect', 'disconnected', 'error', 'test_mode')),
  scopes TEXT[] NOT NULL DEFAULT '{}',
  encrypted_access_token TEXT,
  encrypted_refresh_token TEXT,
  token_expires_at TIMESTAMPTZ,
  sync_cursor TEXT,
  watch_expires_at TIMESTAMPTZ,
  last_synced_at TIMESTAMPTZ,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, provider)
);

-- 3. source_events
CREATE TABLE IF NOT EXISTS public.source_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  connected_account_id UUID REFERENCES public.connected_accounts(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL CHECK (source_type IN ('file_upload', 'note', 'gmail', 'google_calendar', 'web_research', 'reconciliation')),
  external_event_id TEXT,
  dedupe_key TEXT NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'processed', 'failed', 'skipped_duplicate')),
  error_message TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_source_events_user_dedupe
  ON public.source_events(user_id, dedupe_key);
CREATE INDEX IF NOT EXISTS idx_source_events_user_status
  ON public.source_events(user_id, status, received_at DESC);

-- 4. source_items
CREATE TABLE IF NOT EXISTS public.source_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_event_id UUID REFERENCES public.source_events(id) ON DELETE SET NULL,
  connected_account_id UUID REFERENCES public.connected_accounts(id) ON DELETE SET NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('document', 'note', 'email', 'calendar_event', 'web_page')),
  external_id TEXT,
  title TEXT NOT NULL,
  storage_path TEXT,
  mime_type TEXT,
  file_size_bytes BIGINT,
  extracted_text TEXT,
  summary TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  content_hash TEXT,
  processing_status TEXT NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending', 'extracted', 'analyzed', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_source_items_user_external
  ON public.source_items(user_id, item_type, external_id)
  WHERE external_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_source_items_user_type
  ON public.source_items(user_id, item_type, created_at DESC);

-- 5. projects
CREATE TABLE IF NOT EXISTS public.projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  domain TEXT NOT NULL DEFAULT 'general',
  color TEXT NOT NULL DEFAULT '#4F46E5',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'archived')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_projects_user_status
  ON public.projects(user_id, status);

-- 6. automations
CREATE TABLE IF NOT EXISTS public.automations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('schedule', 'file_upload', 'note_change', 'email_sync', 'calendar_sync')),
  cron_expression TEXT,
  goal_template TEXT NOT NULL,
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_run_at TIMESTAMPTZ,
  next_run_at TIMESTAMPTZ,
  last_status TEXT NOT NULL DEFAULT 'idle' CHECK (last_status IN ('idle', 'running', 'succeeded', 'failed')),
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automations_user_enabled
  ON public.automations(user_id, enabled, next_run_at);

-- 7. workflow_executions (task_id FK attached after tasks creation)
CREATE TABLE IF NOT EXISTS public.workflow_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  task_id UUID,
  automation_id UUID REFERENCES public.automations(id) ON DELETE SET NULL,
  mode TEXT NOT NULL DEFAULT 'reactive' CHECK (mode IN ('reactive', 'proactive', 'recovery')),
  goal TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'awaiting_approval', 'needs_input', 'completed', 'failed', 'cancelled')),
  plan JSONB NOT NULL DEFAULT '[]'::jsonb,
  checkpoint_state JSONB,
  final_report JSONB,
  error_message TEXT,
  step_count INTEGER NOT NULL DEFAULT 0,
  max_steps INTEGER NOT NULL DEFAULT 25,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_executions_user_status
  ON public.workflow_executions(user_id, status, created_at DESC);

-- 8. discoveries
CREATE TABLE IF NOT EXISTS public.discoveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source_item_id UUID REFERENCES public.source_items(id) ON DELETE SET NULL,
  workflow_execution_id UUID REFERENCES public.workflow_executions(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  discovery_type TEXT NOT NULL CHECK (discovery_type IN ('deadline', 'unanswered_email', 'calendar_conflict', 'missing_document', 'incomplete_requirement', 'promised_followup', 'note_task', 'event_prep', 'other')),
  epistemic_label TEXT NOT NULL CHECK (epistemic_label IN ('confirmed', 'ai_possibility', 'recommendation')),
  source_reference TEXT NOT NULL,
  evidence_excerpt TEXT NOT NULL,
  deadline_at TIMESTAMPTZ,
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  confidence NUMERIC(3, 2) NOT NULL CHECK (confidence >= 0 AND confidence <= 1),
  suggested_action TEXT NOT NULL,
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'converted_to_task', 'resolved', 'dismissed')),
  dedupe_fingerprint TEXT NOT NULL,
  discovered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_discoveries_active_dedupe
  ON public.discoveries(user_id, dedupe_fingerprint)
  WHERE status <> 'dismissed';
CREATE INDEX IF NOT EXISTS idx_discoveries_user_status
  ON public.discoveries(user_id, status, priority, discovered_at DESC);

-- 9. tasks
CREATE TABLE IF NOT EXISTS public.tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  discovery_id UUID REFERENCES public.discoveries(id) ON DELETE SET NULL,
  source_item_id UUID REFERENCES public.source_items(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'awaiting_approval', 'completed', 'blocked', 'cancelled')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  due_at TIMESTAMPTZ,
  reminder_at TIMESTAMPTZ,
  origin TEXT NOT NULL DEFAULT 'user' CHECK (origin IN ('user', 'ai_discovered', 'workflow')),
  evidence_summary TEXT,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tasks_user_status_due
  ON public.tasks(user_id, status, due_at);

ALTER TABLE public.workflow_executions
  DROP CONSTRAINT IF EXISTS fk_workflow_executions_task;
ALTER TABLE public.workflow_executions
  ADD CONSTRAINT fk_workflow_executions_task
  FOREIGN KEY (task_id) REFERENCES public.tasks(id) ON DELETE SET NULL;

-- 10. workflow_steps
CREATE TABLE IF NOT EXISTS public.workflow_steps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  workflow_execution_id UUID NOT NULL REFERENCES public.workflow_executions(id) ON DELETE CASCADE,
  step_index INTEGER NOT NULL,
  event_type TEXT NOT NULL,
  agent_name TEXT NOT NULL CHECK (agent_name IN ('orchestrator', 'discovery', 'execution', 'guardian', 'recovery', 'system')),
  status TEXT NOT NULL CHECK (status IN ('started', 'completed', 'failed', 'waiting', 'skipped')),
  action_summary TEXT NOT NULL,
  tool_name TEXT,
  result_summary TEXT,
  duration_ms INTEGER,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflow_steps_execution
  ON public.workflow_steps(workflow_execution_id, step_index ASC);

-- 11. approvals
CREATE TABLE IF NOT EXISTS public.approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  workflow_execution_id UUID REFERENCES public.workflow_executions(id) ON DELETE CASCADE,
  workflow_step_id UUID REFERENCES public.workflow_steps(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL,
  proposed_action TEXT NOT NULL,
  action_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT NOT NULL,
  source_evidence TEXT,
  expected_impact TEXT NOT NULL,
  destination_resource TEXT NOT NULL,
  permissions_involved TEXT[] NOT NULL DEFAULT '{}',
  risk_level TEXT NOT NULL DEFAULT 'medium' CHECK (risk_level IN ('low', 'medium', 'high', 'critical')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'edited', 'rejected', 'expired')),
  user_edited_payload JSONB,
  decision_note TEXT,
  explanation_response TEXT,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_approvals_user_status
  ON public.approvals(user_id, status, created_at DESC);

-- 12. memories
CREATE TABLE IF NOT EXISTS public.memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id UUID REFERENCES public.projects(id) ON DELETE SET NULL,
  category TEXT NOT NULL CHECK (category IN ('user', 'project', 'execution')),
  key TEXT NOT NULL,
  content JSONB NOT NULL DEFAULT '{}'::jsonb,
  provenance TEXT NOT NULL,
  confidence NUMERIC(3, 2) NOT NULL DEFAULT 1.00 CHECK (confidence >= 0 AND confidence <= 1),
  is_user_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memories_user_category
  ON public.memories(user_id, category, updated_at DESC);

-- 13. tool_executions
CREATE TABLE IF NOT EXISTS public.tool_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  workflow_execution_id UUID REFERENCES public.workflow_executions(id) ON DELETE CASCADE,
  workflow_step_id UUID REFERENCES public.workflow_steps(id) ON DELETE SET NULL,
  approval_id UUID REFERENCES public.approvals(id) ON DELETE SET NULL,
  tool_name TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  input_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  output_payload JSONB,
  status TEXT NOT NULL CHECK (status IN ('started', 'succeeded', 'failed', 'blocked_approval')),
  error_code TEXT,
  error_message TEXT,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_tool_executions_idempotency
  ON public.tool_executions(user_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_tool_executions_workflow
  ON public.tool_executions(workflow_execution_id, created_at DESC);

-- 14. audit_logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_created
  ON public.audit_logs(user_id, created_at DESC);

-- 15. time_savings
CREATE TABLE IF NOT EXISTS public.time_savings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  workflow_execution_id UUID REFERENCES public.workflow_executions(id) ON DELETE SET NULL,
  task_id UUID REFERENCES public.tasks(id) ON DELETE SET NULL,
  action_category TEXT NOT NULL,
  estimated_manual_minutes NUMERIC(6, 2) NOT NULL CHECK (estimated_manual_minutes >= 0),
  actual_review_minutes NUMERIC(6, 2) NOT NULL CHECK (actual_review_minutes >= 0),
  dedupe_key TEXT,
  saved_minutes NUMERIC(6, 2) GENERATED ALWAYS AS (GREATEST(0, estimated_manual_minutes - actual_review_minutes)) STORED,
  calculation_basis TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_time_savings_user_created
  ON public.time_savings(user_id, created_at DESC);

-- Attach updated_at triggers to mutable tables
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'connected_accounts',
    'source_items',
    'projects',
    'automations',
    'workflow_executions',
    'discoveries',
    'tasks',
    'approvals',
    'memories',
    'tool_executions'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%I_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%I_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END $$;
