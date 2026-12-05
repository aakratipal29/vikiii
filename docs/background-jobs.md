# Vikiii — Phase 8 Background Jobs

## Setup

Apply `backend/supabase/migrations/003_background_jobs.sql` after migrations 001 and 002. Configure `SUPABASE_SERVICE_ROLE_KEY` on the backend so the worker can call the privileged atomic claim function. The service-role key stays server-side. `GET /api/v1/health` reports whether the worker has the required key configured.

The worker starts with the backend server. It polls every second, claims up to ten due jobs via `claim_background_jobs`, and runs jobs sequentially. Database row locks with `SKIP LOCKED` prevent multiple backend instances from claiming the same job. A five-minute lease allows a different instance to recover work after a worker crash.

## Job types

- `analyze_source_item`: runs document/note/email/calendar source extraction and discovery analysis.
- `sync_provider`: syncs Gmail or Google Calendar during periodic reconciliation.
- `automation_run`: runs an enabled event-triggered or scheduled automation through the existing workflow graph. The source job ID is unique on the workflow record, so retries reuse the same workflow.
- `reconcile_user`: queues connected-account syncs and any pending or extracted source analysis.

Document uploads and note create/update operations enqueue analysis and matching automation triggers. Gmail/Calendar sync enqueues source analysis and matching sync automations. Periodic reconciliation runs every 15 minutes. Scheduled automations use five-field numeric cron expressions in UTC and are scanned every 30 seconds.

## Retry and deduplication

Jobs are unique by `(user_id, dedupe_key)`. Failed jobs are retried up to five attempts with exponential backoff capped at one hour; expired worker leases can be reclaimed. Jobs at their retry limit are marked `dead`. Event and source revision keys prevent duplicate analysis and automation runs. Each user-owned job is inserted through an RLS-scoped client; the backend worker uses the service-role client only for claimed, user-ID-scoped work.

The queue is Postgres-backed and does not require Redis. Live multi-instance claiming, migration/RLS behavior, OAuth sync, and scheduled execution still need verification against a configured Supabase deployment.
