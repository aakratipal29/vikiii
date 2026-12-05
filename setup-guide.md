# Vikiii Setup and Deployment Guide

## Local requirements

- Node.js 20+ and npm
- A Supabase project
- Optional: Gemini API key, Google OAuth app, Tavily key

Install dependencies with `npm ci`. Copy `.env.example` to `.env` and `frontend/.env.example` to `frontend/.env.local`. Generate a 32-byte encryption key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`; put it only in the backend environment as `TOKEN_ENCRYPTION_KEY`.

Apply SQL migrations `001_initial_schema.sql` through `005_public_role_grants.sql` in numeric order using the Supabase SQL Editor. Migration 005 grants the required PostgREST table privileges while retaining RLS and the encrypted-token column restriction. The service-role key is required by the backend worker and must never be placed in a `VITE_` variable or frontend file.

Run the API with `npm run dev:backend` and the UI with `npm run dev:frontend` in separate terminals. Check `/api/v1/health` and the browser network panel. A missing migration or provider credential is reported by the API logs/health response; it does not prevent the basic UI from loading.

## Google OAuth

Configure the Google OAuth consent screen and add the callback URL `https://YOUR_API_HOST/api/v1/integrations/google/callback` (local: `http://localhost:5000/api/v1/integrations/google/callback`). Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REDIRECT_URI` on the backend. Gmail send requires the `gmail.send` scope; users connected before that scope was added must reconnect. Calendar writes require `calendar.events`. Use Local Test Mode for demonstrations without live provider access.

## Vercel frontend

The root `vercel.json` builds the monorepo and serves `frontend/dist`. Set these Vercel project environment variables before building:

- `VITE_API_BASE_URL=https://YOUR_RENDER_API_HOST/api/v1`
- `VITE_SUPABASE_URL=https://YOUR_SUPABASE_PROJECT.supabase.co`
- `VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY`

Set backend `FRONTEND_URL` to the deployed Vercel origin. Redeploy the frontend after changing any `VITE_` value because Vite embeds those public values at build time.

## Render backend

The root `render.yaml` defines the API service. Add backend secrets in the Render dashboard: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `TOKEN_ENCRYPTION_KEY`, plus optional Gemini, Google, and web-search credentials. Set `FRONTEND_URL` to the Vercel origin. Render provides `PORT` automatically. The service health check is `/api/v1/health`.

## Before production

Run `npm run preflight:deployment` to check required configuration and migration files without printing secret values. This local check cannot confirm remote SQL application. Apply and verify all migrations, test RLS with two distinct Supabase users, configure OAuth redirect origins, review provider scopes and consent-screen verification requirements, and run `npm run build`, `npm test`, and `npm run check:bundle`. Keep Supabase service-role, Google client-secret, Gemini, and encryption keys only in server-side secret storage. This repository does not deploy to external accounts automatically.
