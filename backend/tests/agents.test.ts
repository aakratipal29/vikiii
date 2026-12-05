import { describe, expect, it } from 'vitest';
import { discoverEvidence } from '../src/agents/discovery.agent.js';
import { proposeActions } from '../src/agents/execution.agent.js';
import { orchestrateGoal } from '../src/agents/orchestrator.agent.js';
import { reviewWorkflow } from '../src/agents/guardian.agent.js';
import type { SourceContext } from '../src/agents/contracts.js';
import { runWorkflowGraph } from '../src/workflows/orchestrator.graph.js';
import { runWorkflowTools } from '../src/workflows/workflowTools.service.js';

const SOURCE_ID = 'aaee9cf2-d9bd-4d6c-a012-09b1e86b7a99';
const source: SourceContext = {
  id: SOURCE_ID,
  itemType: 'note',
  title: 'Application note',
  extractedText: 'Please return the signed application form by December 15, 2026.',
  createdAt: '2026-12-01T08:00:00.000Z',
};

describe('Phase 6 specialist agent contracts', () => {
  it('Orchestrator produces a bounded plan in fallback mode', async () => {
    const result = await orchestrateGoal('Review my application', [source], 25);
    expect(result.planningMode).toBe('fallback');
    expect(result.steps.length).toBeGreaterThan(0);
    expect(result.steps.length).toBeLessThanOrEqual(25);
    expect(result.steps.some((step) => step.assignedAgent === 'discovery')).toBe(true);
  });

  it('Discovery produces evidence-backed proposals linked to their source', () => {
    const result = discoverEvidence([source]);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      sourceItemId: SOURCE_ID,
      discoveryType: 'deadline',
      deadlineAt: '2026-12-15T00:00:00.000Z',
      evidenceExcerpt: source.extractedText,
    });
  });

  it('Execution creates proposals and enforces approval flags for external writes', () => {
    const result = proposeActions([
      {
        id: 'send_follow_up',
        title: 'Send a follow-up email',
        assignedAgent: 'execution',
        actionType: 'send_email',
        riskLevel: 'low',
        requiresApproval: false,
      },
    ], [], 'Reply to the committee');
    expect(result[0]).toMatchObject({
      actionType: 'send_email',
      requiresApproval: true,
      status: 'awaiting_approval',
    });
  });

  it('Guardian accepts grounded evidence and rejects fabricated excerpts', () => {
    const proposal = discoverEvidence([source]);
    const plan = [{
      id: 'review',
      title: 'Review the source',
      assignedAgent: 'guardian' as const,
      actionType: 'no_action' as const,
      riskLevel: 'low' as const,
      requiresApproval: false,
    }];
    expect(reviewWorkflow(plan, proposal, [], [source], 25).approved).toBe(true);
    expect(reviewWorkflow(plan, [{ ...proposal[0]!, evidenceExcerpt: 'A made-up deadline is December 15.' }], [], [source], 25).approved)
      .toBe(false);
  });
});

describe('Phase 7 workflow tools', () => {
  it('creates an internal task only for explicit user intent and records an idempotent tool result', async () => {
    const insertedTask: Array<Record<string, unknown>> = [];
    const toolUpdates: Array<Record<string, unknown>> = [];
    const supabase = {
      from(table: string) {
        let inserted: Record<string, unknown> | undefined;
        let updated: Record<string, unknown> | undefined;
        const query: Record<string, (...args: unknown[]) => unknown> = {};
        query.select = () => query;
        query.eq = () => query;
        query.insert = (value) => { inserted = value as Record<string, unknown>; return query; };
        query.update = (value) => { updated = value as Record<string, unknown>; return query; };
        query.maybeSingle = async () => table === 'profiles'
          ? { data: { automation_permissions: { allow_internal_tasks: true } }, error: null }
          : { data: null, error: null };
        query.single = async () => {
          if (table === 'tool_executions') return { data: { id: 'tool-exec-1' }, error: null };
          if (table === 'tasks') {
            insertedTask.push(inserted!);
            return { data: {
              id: 'task-1', user_id: 'user-1', project_id: null, discovery_id: null,
              source_item_id: null, title: inserted!.title, description: inserted!.description,
              status: 'todo', priority: 'medium', due_at: inserted!.due_at, reminder_at: null,
              origin: inserted!.origin, evidence_summary: inserted!.evidence_summary,
              completed_at: null, created_at: '2026-12-05T00:00:00.000Z', updated_at: '2026-12-05T00:00:00.000Z',
            }, error: null };
          }
          return { data: null, error: null };
        };
        query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
          if (table === 'tool_executions' && updated) toolUpdates.push(updated);
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        };
        return query;
      },
    };
    const discoveries = discoverEvidence([source]);
    const proposals = proposeActions([], discoveries, 'Please create a task for the deadline in this note.');
    const results = await runWorkflowTools(
      'user-1', supabase as never,
      { id: 'workflow-phase7', goal: 'Please create a task for the deadline in this note.' },
      discoveries, proposals, []
    );

    expect(results[0]).toMatchObject({ toolName: 'task_database', status: 'succeeded' });
    expect(insertedTask[0]).toMatchObject({ origin: 'workflow', due_at: '2026-12-15T00:00:00.000Z' });
    expect(toolUpdates[0]).toMatchObject({ status: 'succeeded' });
  });
});

describe('Phase 6 LangGraph workflow', () => {
  it('runs the specialist nodes in order and persists per-node checkpoint summaries', async () => {
    const events: Array<Record<string, unknown>> = [];
    const workflowUpdates: Array<Record<string, unknown>> = [];
    const discoveryRows: Array<Record<string, unknown>> = [];
    const supabase = {
      from(table: string) {
        let inserted: Record<string, unknown> | undefined;
        let updated: Record<string, unknown> | undefined;
        const query: Record<string, (...args: unknown[]) => unknown> = {};
        query.select = () => query;
        query.eq = () => query;
        query.order = () => query;
        query.limit = () => query;
        query.insert = (value) => {
          inserted = value as Record<string, unknown>;
          return query;
        };
        query.update = (value) => {
          updated = value as Record<string, unknown>;
          return query;
        };
        query.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
          if (table === 'source_items') {
            return Promise.resolve({ data: [sourceRow], error: null }).then(resolve, reject);
          }
          if (table === 'workflow_steps' && inserted) events.push(inserted);
          if (table === 'discoveries' && inserted) discoveryRows.push(inserted);
          if (table === 'workflow_executions' && updated) workflowUpdates.push(updated);
          return Promise.resolve({ data: null, error: null }).then(resolve, reject);
        };
        return query;
      },
    };
    const sourceRow = {
      id: SOURCE_ID,
      item_type: source.itemType,
      title: source.title,
      extracted_text: source.extractedText,
      created_at: source.createdAt,
    };

    await runWorkflowGraph('user-1', supabase as never, {
      id: 'workflow-test-1',
      goal: 'Review my application deadline',
      mode: 'reactive',
      maxSteps: 25,
    });

    expect(events.map((event) => event.agent_name)).toEqual([
      'orchestrator', 'discovery', 'execution', 'guardian', 'execution',
    ]);
    expect(workflowUpdates.some((update) => update.status === 'completed')).toBe(true);
    expect(workflowUpdates.some((update) => Boolean(update.checkpoint_state))).toBe(true);
    expect(discoveryRows).toHaveLength(1);
    expect(discoveryRows[0]).toMatchObject({ user_id: 'user-1', status: 'open' });
    expect(typeof discoveryRows[0]!.dedupe_fingerprint).toBe('string');
  });
});
