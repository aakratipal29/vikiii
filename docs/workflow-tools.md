# Vikiii — Phase 7 Workflow Tools

`POST /api/v1/workflows` queues a goal. `POST /api/v1/workflows/:id/run` claims the queued row once and invokes the LangGraph flow. User-scoped source records are loaded, reviewed, and persisted as deduplicated `discoveries`. Guardian checks evidence before the tool node is reached.

## Available workflow actions

- **Tasks:** Vikiii creates one internal task from the strongest source candidate only when the user's goal explicitly asks to create/add/make/turn something into a task. The profile's `allow_internal_tasks` setting is checked. The task retains its source item and evidence summary.
- **Reminders:** An explicit reminder request requires a verified source date and `allow_internal_reminders`. A reminder is stored on an internal task; notification scheduling is part of the background-jobs phase.
- **Gmail drafts:** The goal must include a recipient, subject, and body in the form `Draft an email to name@example.com subject: Subject body: Message`. Gmail's existing integration checks `allow_email_drafts` and returns a real draft ID or a clearly labeled Local Test Mode fixture.
- **Research:** A plan with a research action calls the configured Tavily provider or the public Wikipedia search fallback. At most five results are retained. A read-only search is retried once after an error.

Every invoked action writes a `tool_executions` row with a deterministic workflow-scoped idempotency key, status, duration, and bounded output. A previously successful operation returns its stored result instead of running again. Uncertain earlier attempts are not repeated, avoiding duplicate side effects.

## Safety and current limits

Sending email and calendar writes create a durable approval request only when the goal supplies complete explicit details. Use `Send email to name@example.com subject: Subject body: Message` or `Create calendar event: Title; start: 2026-12-10T14:00:00+05:30; end: 2026-12-10T15:00:00+05:30; description: Details`. The workflow pauses in `awaiting_approval`; missing or invalid details produce `needs_input`, and no external action is called.

Approving validates the original or user-edited JSON payload, atomically claims the pending decision, writes an idempotency record, and then sends through Gmail or inserts a Google Calendar event. Provider responses are fetched again by resource ID before the workflow reports a verified outcome. Local Test Mode creates labeled fixtures only. Rejection completes the paused workflow with a recorded rejection and performs no external action. Gmail connections need the `gmail.send` OAuth scope; users with an earlier connection must reconnect to grant it. Approval execution is synchronous with the decision request, while durable workflow/tool records preserve the result.

Memory create/update/delete operations and approval requests/decisions write audit entries without copying memory contents into the audit log. Only one source-derived task or reminder and one research action can run per workflow. End-to-end provider and database persistence checks require configured Google and Supabase services.
