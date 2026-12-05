# Vikiii — REST API & SSE Contract Plan

**Base URL:** `/api/v1`  
**Auth:** `Authorization: Bearer <supabase_jwt>` required on all routes except `/api/v1/health` and `/api/v1/auth/*` (and OAuth callback with signed state).

---

## 1. Standard Response Envelope

```json
{
  "success": true,
  "data": {},
  "meta": { "requestId": "uuid", "timestamp": "2026-12-05T13:00:00.000Z" }
}
```

Error response (never exposes stack traces or secrets):

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable message",
    "details": []
  }
}
```

---

## 2. Endpoint Groups

| Group | Endpoints | Purpose |
| --- | --- | --- |
| **Health** | `GET /api/v1/health` | Service, DB connectivity, and configuration status |
| **Auth** | `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me` | Wraps/verifies Supabase Auth session & ensures `profiles` row exists |
| **Profile** | `GET /api/v1/profile`, `PATCH /api/v1/profile` | Timezone, working hours, notification & automation permissions |
| **Projects** | `GET /api/v1/projects`, `POST /api/v1/projects`, `PATCH /api/v1/projects/:id`, `DELETE /api/v1/projects/:id` | Project CRUD |
| **Tasks** | `GET /api/v1/tasks`, `POST /api/v1/tasks`, `PATCH /api/v1/tasks/:id`, `DELETE /api/v1/tasks/:id` | Task CRUD, filters (`status`, `priority`, `projectId`), status transitions |
| **Discoveries** | `GET /api/v1/discoveries`, `POST /api/v1/discoveries/:id/convert`, `PATCH /api/v1/discoveries/:id` | Attention Radar feed, resolve, dismiss, edit, convert discovery to task |
| **Workflows** | `POST /api/v1/workflows`, `POST /api/v1/workflows/:id/run`, `GET /api/v1/workflows`, `GET /api/v1/workflows/:id`, `POST /api/v1/workflows/:id/cancel` | Queue a goal, run its bounded agent graph and authorized tools, inspect plan/steps/results, cancel while queued |
| **Events (SSE)** | `GET /api/v1/events/stream?workflowId=...` | Authenticated, user-scoped SSE stream of persisted workflow steps and status changes; sends heartbeats and closes at a terminal status |
| **Approvals** | `GET /api/v1/approvals`, `POST /api/v1/approvals/:id/approve`, `POST /api/v1/approvals/:id/reject`, `POST /api/v1/approvals/:id/explain` | Backend-enforced approve (with optional edited payload), reject, or AI explanation |
| **Automations** | `GET /api/v1/automations`, `POST /api/v1/automations`, `PATCH /api/v1/automations/:id`, `DELETE /api/v1/automations/:id`, `POST /api/v1/automations/:id/run` | Manage scheduled/event automations & view run history |
| **Documents & Notes** | `GET /api/v1/documents`, `POST /api/v1/documents/upload`, `POST /api/v1/documents/:id/analyze`, `GET /api/v1/documents/:id/signed-url`, `DELETE /api/v1/documents/:id`, `GET /api/v1/notes`, `POST /api/v1/notes`, `PATCH /api/v1/notes/:id` | Upload private files and manage notes; uploads and note changes enqueue background source analysis and matching automations |
| **Memories** | `GET /api/v1/memories`, `POST /api/v1/memories`, `PATCH /api/v1/memories/:id`, `DELETE /api/v1/memories/:id` | User, Project, and Execution memory CRUD |
| **Integrations** | `GET /api/v1/integrations`, `GET /api/v1/integrations/:provider/connect`, `GET /api/v1/integrations/google/callback`, `POST /api/v1/integrations/:provider/sync`, `POST /api/v1/integrations/gmail/drafts`, `DELETE /api/v1/integrations/:provider` | Gmail and Calendar OAuth, Test Mode, sync, draft creation, and disconnect |
| **Analytics** | `GET /api/v1/analytics/summary` | User-scoped task, discovery, workflow, approval, recovery, duration, and per-action estimated time-savings aggregations |
