# Vikiii

Vikiii is a proactive AI workspace that reviews user-authorized documents, notes, email, and calendar data; finds evidence-backed follow-ups; and helps execute bounded tasks with approval gates for external writes.

## Current status

Phases 0–12 are implemented or deployment-prepared locally. Production deployment, live two-user RLS verification, and live Google/Supabase demo rehearsal still require your own configured accounts and credentials.

## Run locally

1. Use Node.js 20 or newer and npm. Copy `.env.example` to `.env` and fill in the required Supabase values. Copy the three `VITE_` values into `frontend/.env.local`.
2. In Supabase SQL Editor, apply `backend/supabase/migrations/001_initial_schema.sql` through `005_public_role_grants.sql` in numeric order.
3. In one terminal run `npm run dev:backend`; in another run `npm run dev:frontend`.
4. Open `http://localhost:5173`. Backend health is at `http://localhost:5000/api/v1/health`.

See [setup-guide.md](setup-guide.md) for Google OAuth and deployment configuration, and [hackathon-demo.md](hackathon-demo.md) for the walkthrough.

## Checks

```sh
npm run build
npm test
npm run check:bundle
```

Local Test Mode is clearly labeled and never sends real Gmail or Calendar writes.
