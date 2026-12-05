# Vikiii — Agent Architecture

Vikiii currently implements one Orchestrator and three specialist agents on LangGraph.js. Outputs are Zod-validated, graph routing is bounded, and workflow events plus sanitized state snapshots are saved to the database. Phase 6 generates proposals only; it does not invoke action tools. LangGraph uses an in-memory checkpointer, so graph execution does not resume after a process restart.

## Orchestrator

Implemented in `backend/src/agents/orchestrator.agent.ts`. It creates a structured plan with Gemini when configured and otherwise uses a deterministic fallback. The graph loads up to 50 user-owned source items, routes to Discovery when source review is planned and sources exist, and enforces a maximum of 25 steps. Workflow events and sanitized checkpoints are written to `workflow_steps` and `workflow_executions`.

Approval pause/resume, restart-resume, SSE emission, and failure-recovery loops are future work.

## Discovery agent

Implemented in `backend/src/agents/discovery.agent.ts`. It examines stored document and note text and returns candidates for deadlines, promised follow-ups, and note tasks. Proposals include source IDs, excerpts, references, confidence, and any detected date. Source text is treated as untrusted data.

## Execution agent

Implemented in `backend/src/agents/execution.agent.ts`. It converts plan steps and discoveries into structured action proposals with risk and approval metadata. It does not execute tools in Phase 6. Email sending and calendar writes are marked as requiring approval.

## Guardian agent

Implemented in `backend/src/agents/guardian.agent.ts`. It checks that discovery excerpts match their sources, checks detected deadlines against deterministic extraction, and verifies approval flags and critical-risk blocking. It returns a structured verdict before the report is marked complete.

## Shared graph state

The LangGraph state in `backend/src/workflows/state.ts` contains:

```typescript
interface VikiiiWorkflowState {
  workflowExecutionId: string;
  userId: string;
  mode: 'reactive' | 'proactive' | 'recovery';
  goal: string;
  maxSteps: number;
  stepCount: number;
  sourceItems: SourceContext[];
  plan: PlanStep[];
  planningMode: 'gemini' | 'fallback';
  discoveries: DiscoveryProposal[];
  proposedActions: ActionProposal[];
  guardianVerdict: GuardianVerdict | null;
  status: 'running' | 'completed' | 'failed';
  finalReport: Record<string, unknown> | null;
}
```

## Workflow runner

`POST /api/v1/workflows` queues a user-scoped workflow. `POST /api/v1/workflows/:id/run` claims it once and runs the graph synchronously. The Orchestrator, Discovery, Execution, and Guardian nodes record workflow events and database checkpoint snapshots. The final report explicitly records `toolsExecuted: false`. `MemorySaver` provides in-process LangGraph checkpoints; database snapshots are persisted for inspection but are not yet used to resume graph execution after restart.
