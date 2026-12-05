# Security Validation

## Automated local checks

Run `npm test` for authentication/user-scope tests, prompt-injection guard tests, source deduplication tests, and RLS policy migration assertions. Run `npm run check:bundle` after `npm run build` to scan generated frontend files for server-secret assignments or private-key blocks.

These checks validate application behavior and migration contents. They do not replace a live database RLS test.

## Supabase two-user RLS check

Use two disposable test users and their normal authenticated sessions. Never run this check with the service-role key.

1. User A creates one note, task, workflow, and memory. Save each UUID.
2. While authenticated as User B, list each collection and confirm User A's rows are absent.
3. As User B, request User A's known row IDs through the API and confirm the API returns not found or an empty result without exposing row contents.
4. Repeat the reverse direction to confirm both users remain isolated.
5. In Supabase SQL Editor, inspect `pg_policies` for the user-owned tables and confirm the policies from migration 002 are enabled. Confirm the `authenticated` role cannot select the encrypted OAuth token columns.
6. Confirm User A can still perform normal CRUD on their own rows and that the API's workflow SSE stream rejects User B's workflow ID.

Record the Supabase project, migration versions, date, and pass/fail outcome in the release notes. Do not include JWTs or secret values.

## Provider-side outcome check

Use dedicated test Google accounts. Verify Gmail send and Calendar insert only after a user approval, inspect the resulting provider resource, and test a missing `gmail.send` scope to confirm the app reports reconnect guidance. The standard test suite uses Local Test Mode and does not send messages or create live events.
