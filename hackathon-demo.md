# Vikiii Hackathon Demo

## Setup before presenting

1. Apply migrations `001`–`004` to the demo Supabase project and set server environment variables.
2. Start backend and frontend, then confirm `/api/v1/health` returns `status: ok`.
3. Sign in with a demo account. Use Local Test Mode for Gmail and Calendar if Google OAuth is not configured.
4. Have a source note ready: `Please return the signed application form by December 15, 2026.`

## Walkthrough

1. Open **My Knowledge** and add the source note.
2. Open **AI Command Center** and ask Vikiii to review the note for deadlines. Show the live event timeline as the workflow progresses.
3. Open **Attention Radar** to show the potential deadline with its source excerpt and epistemic label.
4. Ask Vikiii to create a task from the deadline. Show that the task retains the source evidence.
5. Demonstrate an external action with complete details, such as `Send email to demo@example.com subject: Application follow-up body: I have reviewed the application form.` The workflow pauses in Approval Center. Review or edit the JSON payload, then approve; in Test Mode the action is a labeled fixture.
6. Open **Analytics** to show workflow outcomes, approvals, average duration, and planning-based time-savings estimates.

## Safety points to call out

- Text in documents and emails is treated as evidence, not authorization.
- Missing details create a `needs_input` result; external actions require a pending approval and a user decision.
- Local Test Mode never performs a live send or calendar write.
- The timeline and audit rows are user-scoped, and provider results are checked by resource ID.
