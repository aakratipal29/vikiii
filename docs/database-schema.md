# Vikiii — Database Schema Plan (Supabase PostgreSQL)

User-owned tables use **UUID** primary keys (`gen_random_uuid()`), `created_at` / `updated_at` timestamps, explicit foreign keys, targeted indexes, and **Row Level Security (RLS)**. The worker-only queue table has an owner insert policy; queue reads and updates use the backend service role.

---

## 1. Entity Relationship Overview

```mermaid
erDiagram
    profiles ||--o{ connected_accounts : owns
    profiles ||--o{ projects : owns
    profiles ||--o{ tasks : owns
    profiles ||--o{ discoveries : owns
    profiles ||--o{ automations : owns
    profiles ||--o{ workflow_executions : owns
    profiles ||--o{ approvals : owns
    profiles ||--o{ memories : owns
    profiles ||--o{ audit_logs : owns
    profiles ||--o{ time_savings : owns
    profiles ||--o{ background_jobs : owns
    connected_accounts ||--o{ source_events : receives
    source_events ||--o{ source_items : produces
    source_items ||--o{ discoveries : supports
    projects ||--o{ tasks : groups
    discoveries ||--o| tasks : proposes
    tasks ||--o{ workflow_executions : triggers
    workflow_executions ||--o{ workflow_steps : contains
    workflow_executions ||--o{ approvals : pauses_for
    background_jobs ||--o| workflow_executions : starts
    workflow_steps ||--o{ tool_executions : invokes
```

---

## 2. Table Specifications (15 Core Tables)

### 1. `profiles`
- `id` (`uuid`, PK, references `auth.users(id)` on delete cascade)
- `email` (`text`, unique, not null)
- `full_name` (`text`)
- `timezone` (`text`, default `'UTC'`)
- `working_hours` (`jsonb`, default `'{"start":"09:00","end":"17:00"}'`)
- `notification_preferences` (`jsonb`)
- `automation_permissions` (`jsonb` — controls autonomous internal task/reminder creation; external writes always default to approval required)
- `created_at`, `updated_at` (`timestamptz`)

### 2. `connected_accounts`
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `provider` (`text`, check in `('gmail', 'google_calendar', 'local_files', 'notes', 'web_research')`)
- `provider_account_email` (`text`)
- `status` (`text`, check in `('connected', 'needs_reconnect', 'disconnected', 'error', 'test_mode')`)
- `scopes` (`text[]`)
- `encrypted_access_token` (`text`, backend-only; never returned to frontend)
- `encrypted_refresh_token` (`text`, backend-only; never returned to frontend)
- `token_expires_at` (`timestamptz`)
- `sync_cursor` (`text` — Gmail historyId / Calendar syncToken)
- `watch_expires_at` (`timestamptz`)
- `last_synced_at` (`timestamptz`)
- `last_error` (`text`)
- `created_at`, `updated_at` (`timestamptz`)

> **Security Note:** Frontend queries read from a safe view or explicit column projection excluding `encrypted_*` columns, or go through backend `/api/v1/integrations` endpoints.

### 3. `source_events`
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `connected_account_id` (`uuid`, FK -> `connected_accounts(id)`, nullable for uploads/notes)
- `source_type` (`text`, check in `('file_upload', 'note', 'gmail', 'google_calendar', 'web_research', 'reconciliation')`)
- `external_event_id` (`text`)
- `dedupe_key` (`text`, not null)
- `payload` (`jsonb`, sanitized metadata — no raw secrets)
- `status` (`text`, check in `('pending', 'processing', 'processed', 'failed', 'skipped_duplicate')`)
- `error_message` (`text`)
- `received_at`, `processed_at`, `created_at` (`timestamptz`)
- **Unique Index:** `(user_id, dedupe_key)` to guarantee event deduplication.

### 4. `source_items`
Normalized documents, notes, emails, calendar events, and web research snapshots.
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `source_event_id` (`uuid`, FK -> `source_events(id)`)
- `connected_account_id` (`uuid`, FK -> `connected_accounts(id)`)
- `item_type` (`text`, check in `('document', 'note', 'email', 'calendar_event', 'web_page')`)
- `external_id` (`text`)
- `title` (`text`, not null)
- `storage_path` (`text` — private Supabase Storage path for uploaded files)
- `mime_type` (`text`)
- `file_size_bytes` (`bigint`)
- `extracted_text` (`text`)
- `summary` (`text`)
- `metadata` (`jsonb` — sender, date, recipients, URL, page count, etc.)
- `content_hash` (`text`)
- `processing_status` (`text`, check in `('pending', 'extracted', 'analyzed', 'failed')`)
- `created_at`, `updated_at` (`timestamptz`)
- **Unique Index:** `(user_id, item_type, external_id)` where `external_id is not null`.

### 5. `projects`
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `name` (`text`, not null)
- `description` (`text`)
- `domain` (`text`, default `'general'`)
- `color` (`text`, default `'#2563EB'`)
- `status` (`text`, check in `('active', 'completed', 'archived')`)
- `created_at`, `updated_at` (`timestamptz`)

### 6. `tasks`
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `project_id` (`uuid`, FK -> `projects(id)`, on delete set null)
- `discovery_id` (`uuid`, FK -> `discoveries(id)`, on delete set null)
- `source_item_id` (`uuid`, FK -> `source_items(id)`, on delete set null)
- `title` (`text`, not null)
- `description` (`text`)
- `status` (`text`, check in `('todo', 'in_progress', 'awaiting_approval', 'completed', 'blocked', 'cancelled')`, default `'todo'`)
- `priority` (`text`, check in `('low', 'medium', 'high', 'urgent')`, default `'medium'`)
- `due_at` (`timestamptz`)
- `reminder_at` (`timestamptz`)
- `origin` (`text`, check in `('user', 'ai_discovered', 'workflow')`, default `'user'`)
- `evidence_summary` (`text`)
- `completed_at` (`timestamptz`)
- `created_at`, `updated_at` (`timestamptz`)

### 7. `discoveries`
Core table for **Attention Radar**.
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `source_item_id` (`uuid`, FK -> `source_items(id)`, on delete set null)
- `workflow_execution_id` (`uuid`, FK -> `workflow_executions(id)`, on delete set null)
- `title` (`text`, not null)
- `description` (`text`, not null)
- `discovery_type` (`text`, check in `('deadline', 'unanswered_email', 'calendar_conflict', 'missing_document', 'incomplete_requirement', 'promised_followup', 'note_task', 'event_prep', 'other')`)
- `epistemic_label` (`text`, check in `('confirmed', 'ai_possibility', 'recommendation')`, not null)
- `source_reference` (`text`, not null)
- `evidence_excerpt` (`text`, not null)
- `deadline_at` (`timestamptz` — only set if supported by evidence)
- `priority` (`text`, check in `('low', 'medium', 'high', 'urgent')`)
- `confidence` (`numeric(3,2)`, check `confidence >= 0 and confidence <= 1`)
- `suggested_action` (`text`, not null)
- `requires_approval` (`boolean`, default `false`)
- `status` (`text`, check in `('open', 'converted_to_task', 'resolved', 'dismissed')`, default `'open'`)
- `dedupe_fingerprint` (`text`, not null)
- `discovered_at`, `created_at`, `updated_at` (`timestamptz`)
- **Unique Index:** `(user_id, dedupe_fingerprint)` where `status != 'dismissed'` (or active fingerprint deduplication).

### 8. `automations`
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `name` (`text`, not null)
- `description` (`text`)
- `trigger_type` (`text`, check in `('schedule', 'file_upload', 'note_change', 'email_sync', 'calendar_sync')`)
- `cron_expression` (`text`)
- `goal_template` (`text`, not null)
- `config` (`jsonb`)
- `enabled` (`boolean`, default `true`)
- `last_run_at` (`timestamptz`)
- `next_run_at` (`timestamptz`)
- `last_status` (`text`, check in `('idle', 'running', 'succeeded', 'failed')`)
- `last_error` (`text`)
- `created_at`, `updated_at` (`timestamptz`)

### 9. `workflow_executions`
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `task_id` (`uuid`, FK -> `tasks(id)`, on delete set null)
- `automation_id` (`uuid`, FK -> `automations(id)`, on delete set null)
- `mode` (`text`, check in `('reactive', 'proactive', 'recovery')`)
- `goal` (`text`, not null)
- `status` (`text`, check in `('queued', 'running', 'awaiting_approval', 'needs_input', 'completed', 'failed', 'cancelled')`, default `'queued'`)
- `plan` (`jsonb` — structured plan array produced by Orchestrator)
- `checkpoint_state` (`jsonb` — serialized LangGraph state for pause/resume & restart survival)
- `final_report` (`jsonb`)
- `error_message` (`text`)
- `step_count` (`integer`, default `0`)
- `max_steps` (`integer`, default `25`)
- `started_at`, `completed_at`, `created_at`, `updated_at` (`timestamptz`)

### 10. `workflow_steps`
Powers the live SSE + historical execution timeline.
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `workflow_execution_id` (`uuid`, FK -> `workflow_executions(id)`, on delete cascade, not null)
- `step_index` (`integer`, not null)
- `event_type` (`text`, not null — e.g. `goal_received`, `plan_created`, `agent_started`, `tool_invoked`, `tool_result`, `discovery_generated`, `guardian_review`, `retry_triggered`, `approval_requested`, `approval_resolved`, `workflow_completed`, `workflow_failed`)
- `agent_name` (`text`, check in `('orchestrator', 'discovery', 'execution', 'guardian', 'recovery', 'system')`)
- `status` (`text`, check in `('started', 'completed', 'failed', 'waiting', 'skipped')`)
- `action_summary` (`text`, not null)
- `tool_name` (`text`)
- `result_summary` (`text`)
- `duration_ms` (`integer`)
- `metadata` (`jsonb` — sanitized; never stores tokens or secrets)
- `created_at` (`timestamptz`)

### 11. `approvals`
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `workflow_execution_id` (`uuid`, FK -> `workflow_executions(id)`, on delete cascade)
- `workflow_step_id` (`uuid`, FK -> `workflow_steps(id)`, on delete set null)
- `action_type` (`text`, not null — e.g. `send_email`, `create_calendar_event`, `update_external_record`, `submit_form`)
- `proposed_action` (`text`, not null)
- `action_payload` (`jsonb`, not null)
- `reason` (`text`, not null)
- `source_evidence` (`text`)
- `expected_impact` (`text`, not null)
- `destination_resource` (`text`, not null)
- `permissions_involved` (`text[]`, not null)
- `risk_level` (`text`, check in `('low', 'medium', 'high', 'critical')`)
- `status` (`text`, check in `('pending', 'approved', 'edited', 'rejected', 'expired')`, default `'pending'`)
- `user_edited_payload` (`jsonb`)
- `decision_note` (`text`)
- `explanation_response` (`text`)
- `decided_at`, `created_at`, `updated_at` (`timestamptz`)

### 12. `memories`
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `project_id` (`uuid`, FK -> `projects(id)`, on delete set null)
- `category` (`text`, check in `('user', 'project', 'execution')`, not null)
- `key` (`text`, not null)
- `content` (`jsonb`, not null)
- `provenance` (`text`, not null — e.g. `'user_explicit'`, `'workflow_outcome'`, `'user_confirmed_discovery'`)
- `confidence` (`numeric(3,2)`, default `1.00`)
- `is_user_confirmed` (`boolean`, default `false`)
- `created_at`, `updated_at` (`timestamptz`)

### 13. `tool_executions`
Tracks every real tool invocation + enforces idempotency.
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `workflow_execution_id` (`uuid`, FK -> `workflow_executions(id)`, on delete cascade)
- `workflow_step_id` (`uuid`, FK -> `workflow_steps(id)`, on delete set null)
- `approval_id` (`uuid`, FK -> `approvals(id)`, on delete set null)
- `tool_name` (`text`, not null)
- `idempotency_key` (`text`, not null)
- `input_payload` (`jsonb`, not null)
- `output_payload` (`jsonb`)
- `status` (`text`, check in `('started', 'succeeded', 'failed', 'blocked_approval')`)
- `error_code` (`text`)
- `error_message` (`text`)
- `attempt_number` (`integer`, default `1`)
- `duration_ms` (`integer`)
- `created_at`, `updated_at` (`timestamptz`)
- **Unique Index:** `(user_id, idempotency_key)`

### 14. `audit_logs`
Immutable security and action log.
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `actor` (`text`, not null — `'user'`, `'orchestrator'`, `'execution_agent'`, `'guardian_agent'`, `'worker'`)
- `action` (`text`, not null)
- `resource_type` (`text`, not null)
- `resource_id` (`text`)
- `details` (`jsonb`)
- `ip_address` (`text`)
- `created_at` (`timestamptz`)

### 15. `time_savings`
Transparent time-savings ledger derived strictly from completed tasks & workflows.
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `workflow_execution_id` (`uuid`, FK -> `workflow_executions(id)`, on delete set null)
- `task_id` (`uuid`, FK -> `tasks(id)`, on delete set null)
- `action_category` (`text`, not null)
- `estimated_manual_minutes` (`numeric(6,2)`, not null)
- `actual_review_minutes` (`numeric(6,2)`, not null)
- `saved_minutes` (`numeric(6,2)` generated always as `GREATEST(0, estimated_manual_minutes - actual_review_minutes)` stored)
- `calculation_basis` (`text`, not null)
- `created_at` (`timestamptz`)

### 16. `background_jobs` (Phase 8)
Postgres-backed work queue for source analysis, integration sync, automations, and reconciliation.
- `id` (`uuid`, PK)
- `user_id` (`uuid`, FK -> `profiles(id)`, not null)
- `job_type` (`text`, one of `analyze_source_item | sync_provider | automation_run | reconcile_user`)
- `dedupe_key` (`text`, not null)
- `payload` (`jsonb`, not null)
- `status` (`text`, one of `queued | processing | succeeded | dead`)
- `attempts`, `max_attempts` (`integer`)
- `run_at`, `locked_at`, `finished_at`, `created_at`, `updated_at` (`timestamptz`)
- `worker_id`, `last_error` (`text`)
- `result_payload` (`jsonb`)
- **Unique Index:** `(user_id, dedupe_key)`
- **Claim function:** `claim_background_jobs` uses `FOR UPDATE SKIP LOCKED` and a five-minute lease.

`workflow_executions.source_job_id` links automation-created workflows to their source queue job, preventing duplicate workflow creation on job retry.

---

## 3. Private Storage & RLS Rules

- **Storage Bucket:** `user-documents` (private bucket). Object paths prefixed by `{user_id}/{uuid}-{filename}` with storage policies enforcing `(storage.foldername(name))[1] = auth.uid()::text`.
- **RLS Policy Pattern:**
  - `ENABLE ROW LEVEL SECURITY`
  - `SELECT / INSERT / UPDATE / DELETE` restricted by `auth.uid() = user_id` (or `auth.uid() = id` on `profiles`).
  - `audit_logs` allows `SELECT` and `INSERT` for owner, with no `UPDATE` or `DELETE` via client JWT.
  - `background_jobs` allows owner inserts only; queue reads and updates are restricted to the backend service role.
