# Vikiii — System Architecture

> **Product Identity:** **Vikiii** *(renamed from FormGuard)* — *"The AI that makes sure nothing slips through."*  
> **Category:** Universal Proactive Multi-Agent AI Task Automation Platform  
> **Core Principle:** **Discover. Plan. Execute. Verify.**

---

## 1. Architectural Style: Modular Monolith

Vikiii uses a **modular monolith** architecture so a small hackathon team can develop rapidly, share TypeScript contracts, deploy simply (Vercel + Render + Supabase), and maintain clean boundaries without microservice overhead.

### Clear Separation of Concerns

1. **Frontend (`frontend/`)** — React + Vite + TypeScript SPA using Tailwind CSS (primary design system) + selective Material UI components. Communicates strictly via REST (`/api/v1/*`) and Server-Sent Events (`/api/v1/events/stream`). Never holds AI keys, service-role keys, or raw OAuth tokens.
2. **Backend API (`backend/src/routes`, `controllers`, `middleware`, `validators`)** — Express + TypeScript MVC layer. Handles Supabase JWT verification, Zod request validation, rate limiting, CORS, and backend-enforced approval gates. Controllers stay thin and delegate business logic to `services/`.
3. **Agent Orchestration Layer (`backend/src/agents`, `backend/src/workflows`)** — LangGraph.js and Gemini planning with shared state, bounded routing, Guardian review, persisted events, and bounded read-only search retry. Durable restart resume and approval pause/resume are future work.
4. **Tool Execution Layer (`backend/src/workflows/workflowTools.service.ts`)** — User-scoped task/reminder creation, web search, and explicit Gmail draft creation. Tool runs use workflow-scoped idempotency records; external email sends and calendar writes remain blocked pending approval support.
5. **Background Worker & Proactive Engine (`backend/src/workers/backgroundWorker.ts`)** — A Postgres-backed queue handles source analysis, Gmail/Calendar reconciliation, event-triggered automations, and UTC cron automations with atomic claims, leases, retries, and deduplication.
6. **Database, Auth & Storage (Supabase)** — PostgreSQL with Row Level Security (RLS), Supabase Auth (bcrypt + JWT), and private Supabase Storage buckets for uploaded documents.

---

## 2. Exact Technology Stack

| Layer | Technology | Notes |
| --- | --- | --- |
| **Frontend** | React 18+, Vite, TypeScript, React Router | SPA hosted on Vercel |
| **UI & Styling** | Tailwind CSS + selective Material UI (MUI) | Tailwind for layout/cards/typography; MUI for complex widgets (e.g., date/time pickers, data tables) with Preflight compatibility |
| **Forms & Client State** | React Hook Form, Zod, React Context, Axios | Shared Zod/TS contracts from `shared/` |
| **Backend** | Node.js (v26 LTS/Current tested), Express.js, TypeScript | Modular monolith hosted on Render |
| **Validation & Security** | Zod, Helmet, CORS, Express Rate Limit | Strict input + env validation |
| **Database & Auth** | Supabase PostgreSQL, Supabase Auth, Supabase Storage | RLS on all user tables; JWT verified server-side |
| **AI & Agents** | Google Gemini API (`@google/genai`), LangGraph.js (`@langchain/langgraph`) | Backend-only `GEMINI_API_KEY` |
| **Background Jobs** | PostgreSQL-backed job scheduler (default) + optional BullMQ/Redis (`REDIS_URL`) | Works zero-infra locally & on Render; upgrades seamlessly to Redis |
| **Live Streaming** | Server-Sent Events (SSE) | Real-time workflow timeline pushed from backend event bus |
| **Testing** | Vitest + Supertest + Playwright (or React Testing Library) | Unit, API integration, RLS isolation, and workflow tests |

---

## 3. Proposed Project Folder Structure

```text
FormGuard/                      # Workspace root (npm workspaces)
├── frontend/
│   ├── public/
│   └── src/
│       ├── assets/
│       ├── components/
│       │   ├── common/
│       │   ├── layout/
│       │   ├── dashboard/
│       │   ├── command-center/
│       │   ├── attention-radar/
│       │   ├── approvals/
│       │   └── automations/
│       ├── pages/
│       ├── routes/
│       ├── hooks/
│       ├── context/
│       ├── services/
│       ├── types/
│       ├── utils/
│       └── main.tsx
│
├── backend/
│   ├── src/
│   │   ├── config/             # Env validation (Zod), Supabase admin/client, Gemini client
│   │   ├── models/             # DB repository helpers / row mappers
│   │   ├── controllers/        # Thin HTTP handlers
│   │   ├── services/           # Business logic (tasks, discoveries, approvals, analytics)
│   │   ├── routes/             # /api/v1/* Express routers
│   │   ├── middleware/         # JWT auth, rate limiting, error handler, request logger
│   │   ├── validators/         # Zod request schemas
│   │   ├── agents/
│   │   │   ├── orchestrator.ts
│   │   │   ├── discovery.agent.ts
│   │   │   ├── execution.agent.ts
│   │   │   └── guardian.agent.ts
│   │   ├── tools/
│   │   │   ├── documentReader.tool.ts
│   │   │   ├── webSearch.tool.ts
│   │   │   ├── taskDatabase.tool.ts
│   │   │   ├── reminder.tool.ts
│   │   │   ├── email.tool.ts
│   │   │   └── calendar.tool.ts
│   │   ├── workflows/
│   │   │   ├── state.ts
│   │   │   ├── goalExecution.workflow.ts
│   │   │   ├── proactiveDiscovery.workflow.ts
│   │   │   └── failureRecovery.workflow.ts
│   │   ├── integrations/
│   │   │   ├── gmail/
│   │   │   ├── googleCalendar/
│   │   │   └── storage/
│   │   ├── events/             # In-process EventEmitter + SSE stream hub + DB step logger
│   │   ├── workers/            # Scheduled reconciliation + async job runner
│   │   ├── utils/              # Crypto (AES-256-GCM), logger, idempotency, retry backoff
│   │   └── server.ts
│   ├── supabase/
│   │   └── migrations/         # Ordered SQL migrations (tables, indexes, RLS, storage)
│   ├── tests/
│   └── package.json
│
├── shared/
│   └── types/                  # Shared TS interfaces & enums (Task, Discovery, WorkflowEvent, etc.)
│
├── docs/
│   ├── architecture.md
│   ├── database-schema.md
│   ├── agent-architecture.md
│   ├── api-documentation.md
│   └── checklist.md
│
├── .env.example
├── .gitignore
├── README.md
└── package.json
```

---

## 4. Security Boundaries

1. **Authentication & Ownership:** Every protected endpoint verifies the Supabase JWT via `Authorization: Bearer <token>`. User IDs are derived exclusively from the verified token (`req.user.id`), never from request bodies or query parameters.
2. **Row Level Security (RLS):** Enabled on all 15 user-owned PostgreSQL tables. User-scoped queries enforce `auth.uid() = user_id`.
3. **Backend-Only Secrets:** `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `GOOGLE_CLIENT_SECRET`, `WEB_SEARCH_API_KEY`, and `TOKEN_ENCRYPTION_KEY` never leave the backend. No secrets are prefixed with `VITE_`.
4. **Encrypted OAuth Tokens:** Access and refresh tokens in `connected_accounts` are encrypted at rest using AES-256-GCM and stripped from any API response sent to the frontend.
5. **Prompt Injection Defense:** All external data (emails, uploaded PDFs/docs, web snippets, notes) is wrapped as untrusted data blocks with explicit system instructions forbidding instruction-following from source text. Tool execution checks permissions and approval rules independently of LLM output.
6. **Backend Approval Enforcement:** Consequential actions (sending emails, modifying external calendar/records, submitting forms, payments) cannot execute unless a matching `approvals` record has `status = 'approved'` verified on the backend. Payments are strictly blocked from autonomous execution.

---

## 5. Main Workflow Diagrams

### 5.1 Reactive Goal Execution Workflow (with Human Approval & Guardian Verification)

```mermaid
flowchart TD
    U["User Goal in Command Center"] --> O["Central Orchestrator: Plan & Context"]
    O -->|"Stream Plan"| SSE["SSE Live Timeline"]
    O --> D["Discovery Agent: Inspect Authorized Sources"]
    D -->|"Evidence-Backed Discoveries"| G1{"Guardian Review: Grounded & Deduplicated?"}
    G1 -->|"Needs Correction (bounded)"| D
    G1 -->|"Approved"| E["Execution Agent: Run Safe Internal Tools"]
    E -->|"Action Classification"| A{"Requires Approval?"}
    A -->|"No (Tasks, Reminders, Drafts)"| T["Execute Real Tool with Idempotency Key"]
    A -->|"Yes (Send Email, External Write)"| P["Persist Checkpoint & Create Approval Request"]
    P -->|"Status: awaiting_approval"| W["Pause Workflow Until User Decision"]
    W -->|"User Approves / Edits"| T
    W -->|"User Rejects"| RPT
    T -->|"Tool Error?"| REC{"Failure Recovery Controller"}
    REC -->|"Transient -> Bounded Backoff"| T
    REC -->|"Fallback Available"| FB["Execute Approved Fallback (e.g., Internal Reminder)"]
    REC -->|"Auth Expired / Missing Info"| NI["Status: needs_input -> Notify User"]
    T -->|"Succeeded"| G2{"Guardian Verification: Confirm Real Outcome"}
    FB --> G2
    G2 -->|"Mismatch / Incomplete"| E
    G2 -->|"Verified"| RPT["Orchestrator Final Report & Time Savings"]
```

### 5.2 Proactive Attention Radar Workflow

```mermaid
flowchart LR
    UP["File Upload"] --> EV["Source Event Ingestion (Deduplicated)"]
    NT["Note Created/Updated"] --> EV
    GM["Gmail Sync / PubSub"] --> EV
    GC["Calendar Sync / Webhook"] --> EV
    CR["Scheduled Reconciliation Worker"] --> EV
    EV --> SI["Normalize to source_items"]
    SI --> DA["Discovery Agent: Extract Deadlines, Requests, Conflicts"]
    DA --> GA["Guardian Agent: Verify Evidence & Deduplicate"]
    GA --> DB["Save to discoveries (Confirmed vs Possibility vs Recommendation)"]
    DB --> UI["Attention Radar Dashboard"]
```

### 5.3 Self-Healing Failure Recovery Workflow

```mermaid
flowchart TD
    F["Tool Execution Failure"] --> C["Classify Error"]
    C -->|"Rate Limit / Network Timeout"| B["Check Idempotency & Retry Count < Max"]
    B -->|"Yes"| BK["Exponential Backoff + Retry"]
    B -->|"No (Exhausted)"| FB
    C -->|"Auth Expired (401/invalid_grant)"| RE["Mark Integration Needs Reconnect + Status: needs_input"]
    C -->|"Permission Denied (403)"| ST["Stop & Report Audit Log"]
    C -->|"External Write Unavailable"| FB{"Approved Fallback Exists?"}
    FB -->|"Yes (e.g., Internal Reminder)"| EX["Execute Fallback & Record Recovery Attempt"]
    FB -->|"No"| FL["Mark Step Failed & Report Unresolved Issue"]
    EX --> GV["Guardian Verifies Fallback Outcome"]
```
