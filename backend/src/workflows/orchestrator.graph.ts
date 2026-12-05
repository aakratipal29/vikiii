import { END, MemorySaver, START, StateGraph } from '@langchain/langgraph';
import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { handleDbError } from '../utils/dbError.js';
import { AppError, ConflictError, NotFoundError } from '../utils/errors.js';
import { orchestrateGoal } from '../agents/orchestrator.agent.js';
import { discoverEvidence } from '../agents/discovery.agent.js';
import { proposeActions } from '../agents/execution.agent.js';
import { reviewWorkflow } from '../agents/guardian.agent.js';
import type { SourceContext } from '../agents/contracts.js';
import { WorkflowState, type VikiiiWorkflowState } from './state.js';
import { runWorkflowTools } from './workflowTools.service.js';

const MAX_SOURCE_ITEMS = 50;
const MAX_SOURCE_TEXT_CHARS = 200_000;
const MAX_AGENT_STEPS = 25;
const memorySaver = new MemorySaver();

function checkpointPayload(state: VikiiiWorkflowState): Record<string, unknown> {
  return {
    version: 1,
    stepCount: state.stepCount,
    maxSteps: state.maxSteps,
    plan: state.plan,
    planningMode: state.planningMode,
    discoveries: state.discoveries,
    proposedActions: state.proposedActions,
    guardianVerdict: state.guardianVerdict,
    toolResults: state.toolResults,
    status: state.status,
    finalReport: state.finalReport,
  };
}

async function appendAgentCheckpoint(
  state: VikiiiWorkflowState,
  agentName: 'orchestrator' | 'discovery' | 'execution' | 'guardian',
  summary: string,
  resultSummary: string,
  update: Partial<VikiiiWorkflowState>,
  supabase: SupabaseClient
): Promise<Partial<VikiiiWorkflowState>> {
  if (state.stepCount >= Math.min(state.maxSteps, MAX_AGENT_STEPS)) {
    throw new AppError('Workflow exceeded its configured agent step limit', 422, 'WORKFLOW_STEP_LIMIT');
  }

  const stepCount = state.stepCount + 1;
  const nextState = { ...state, ...update, stepCount } as VikiiiWorkflowState;
  const { error: stepError } = await supabase.from('workflow_steps').insert({
    user_id: state.userId,
    workflow_execution_id: state.workflowExecutionId,
    step_index: stepCount,
    event_type: 'agent_node_completed',
    agent_name: agentName,
    status: 'completed',
    action_summary: summary,
    result_summary: resultSummary.slice(0, 2000),
    metadata: { checkpointVersion: 1 },
  });
  if (stepError) handleDbError(stepError, 'workflow_step');

  const workflowUpdate: Record<string, unknown> = {
    checkpoint_state: checkpointPayload(nextState),
    step_count: stepCount,
  };
  if (nextState.plan.length > 0) workflowUpdate.plan = nextState.plan;
  const { error: checkpointError } = await supabase
    .from('workflow_executions')
    .update(workflowUpdate)
    .eq('id', state.workflowExecutionId)
    .eq('user_id', state.userId);
  if (checkpointError) handleDbError(checkpointError, 'workflow_execution');

  return { ...update, stepCount };
}

async function orchestratorNode(
  state: VikiiiWorkflowState,
  config: { configurable?: { supabase?: SupabaseClient } }
): Promise<Partial<VikiiiWorkflowState>> {
  const supabase = config.configurable?.supabase;
  if (!supabase) throw new AppError('Workflow database context is missing', 500, 'WORKFLOW_CONTEXT_MISSING');
  const { data, error } = await supabase
    .from('source_items')
    .select('id, item_type, title, extracted_text, created_at')
    .eq('user_id', state.userId)
    .order('updated_at', { ascending: false })
    .limit(MAX_SOURCE_ITEMS);
  if (error) handleDbError(error, 'source_item');

  const sources: SourceContext[] = (data ?? []).map((row) => ({
    id: row.id as string,
    itemType: row.item_type as SourceContext['itemType'],
    title: row.title as string,
    extractedText: String(row.extracted_text ?? '').slice(0, MAX_SOURCE_TEXT_CHARS),
    createdAt: row.created_at as string,
  }));
  const { steps, planningMode } = await orchestrateGoal(state.goal, sources, state.maxSteps);
  const plan = steps.map((step, index) => ({
    step: index + 1,
    agent: step.assignedAgent,
    status: 'planned',
    ...step,
  }));
  return appendAgentCheckpoint(
    state,
    'orchestrator',
    'Built a bounded plan and loaded the user-authorized source index.',
    `Created ${steps.length} plan step(s) using ${planningMode}; indexed ${sources.length} source item(s).`,
    { sourceItems: sources, plan, planningMode },
    supabase
  );
}

async function discoveryNode(
  state: VikiiiWorkflowState,
  config: { configurable?: { supabase?: SupabaseClient } }
): Promise<Partial<VikiiiWorkflowState>> {
  const supabase = config.configurable?.supabase;
  if (!supabase) throw new AppError('Workflow database context is missing', 500, 'WORKFLOW_CONTEXT_MISSING');
  const discoveries = discoverEvidence(state.sourceItems, 50);
  for (const discovery of discoveries) {
    const dedupeFingerprint = crypto.createHash('sha256')
      .update(`${discovery.sourceItemId}\n${discovery.discoveryType}\n${discovery.evidenceExcerpt.toLowerCase().replace(/\s+/g, ' ').trim()}`)
      .digest('hex');
    const { error } = await supabase.from('discoveries').insert({
      user_id: state.userId,
      workflow_execution_id: state.workflowExecutionId,
      source_item_id: discovery.sourceItemId,
      title: discovery.title,
      description: discovery.description,
      discovery_type: discovery.discoveryType,
      epistemic_label: 'ai_possibility',
      source_reference: discovery.sourceReference,
      evidence_excerpt: discovery.evidenceExcerpt,
      deadline_at: discovery.deadlineAt,
      priority: 'medium',
      confidence: discovery.confidence,
      suggested_action: discovery.suggestedAction,
      requires_approval: false,
      status: 'open',
      dedupe_fingerprint: dedupeFingerprint,
    });
    if (error && error.code !== '23505') handleDbError(error, 'discovery');
  }
  return appendAgentCheckpoint(
    state,
    'discovery',
    'Searched user-owned source text and persisted deduplicated discovery candidates.',
    `Found ${discoveries.length} candidate(s); existing dedupe keys prevent duplicate discovery records.`,
    { discoveries },
    supabase
  );
}

async function toolExecutionNode(
  state: VikiiiWorkflowState,
  config: { configurable?: { supabase?: SupabaseClient } }
): Promise<Partial<VikiiiWorkflowState>> {
  const supabase = config.configurable?.supabase;
  if (!supabase) throw new AppError('Workflow database context is missing', 500, 'WORKFLOW_CONTEXT_MISSING');
  if (!state.guardianVerdict?.approved) return {};

  const toolResults = await runWorkflowTools(
    state.userId,
    supabase,
    { id: state.workflowExecutionId, goal: state.goal },
    state.discoveries,
    state.proposedActions,
    state.plan
  );
  const hasPendingInput = toolResults.some((result) => result.status === 'needs_input' || result.status === 'blocked_approval');
  const hasApproval = toolResults.some((result) => result.status === 'blocked_approval' && typeof result.output?.approvalId === 'string');
  const hasSuccess = toolResults.some((result) => result.status === 'succeeded');
  const hasFailure = toolResults.some((result) => result.status === 'failed');
  const status = hasApproval ? 'awaiting_approval' : hasPendingInput ? 'needs_input' : hasFailure && !hasSuccess ? 'failed' : 'completed';
  const finalReport = {
    ...(state.finalReport ?? {}),
    toolResults,
    toolsExecuted: hasSuccess,
    executionSummary: hasSuccess
      ? `Completed ${toolResults.filter((result) => result.status === 'succeeded').length} tool action(s).`
      : toolResults.length === 0 ? 'No executable tool action was requested.' : 'No tool action completed.',
  };
  await appendAgentCheckpoint(
    { ...state, status },
    'execution',
    'Ran authorized low-risk tools with durable idempotency records and reported blocked actions.',
    `${toolResults.filter((result) => result.status === 'succeeded').length} succeeded; ${toolResults.filter((result) => result.status !== 'succeeded').length} blocked, failed, or need input.`,
    { toolResults, status, finalReport },
    supabase
  );
  const { error } = await supabase.from('workflow_executions').update({
    status,
    final_report: finalReport,
    completed_at: status === 'completed' || status === 'failed' ? new Date().toISOString() : null,
  }).eq('id', state.workflowExecutionId).eq('user_id', state.userId);
  if (error) handleDbError(error, 'workflow_execution');
  return { toolResults, status, finalReport };
}

async function executionNode(
  state: VikiiiWorkflowState,
  config: { configurable?: { supabase?: SupabaseClient } }
): Promise<Partial<VikiiiWorkflowState>> {
  const supabase = config.configurable?.supabase;
  if (!supabase) throw new AppError('Workflow database context is missing', 500, 'WORKFLOW_CONTEXT_MISSING');
  const proposedActions = proposeActions(state.plan, state.discoveries, state.goal);
  return appendAgentCheckpoint(
    state,
    'execution',
    'Prepared structured action proposals without invoking external or database tools.',
    `Prepared ${proposedActions.length} proposal(s); no tool action was executed.`,
    { proposedActions },
    supabase
  );
}

async function guardianNode(
  state: VikiiiWorkflowState,
  config: { configurable?: { supabase?: SupabaseClient } }
): Promise<Partial<VikiiiWorkflowState>> {
  const supabase = config.configurable?.supabase;
  if (!supabase) throw new AppError('Workflow database context is missing', 500, 'WORKFLOW_CONTEXT_MISSING');
  const guardianVerdict = reviewWorkflow(
    state.plan,
    state.discoveries,
    state.proposedActions,
    state.sourceItems,
    Math.min(state.maxSteps, MAX_AGENT_STEPS)
  );
  const status = guardianVerdict.approved ? 'completed' : 'failed';
  const finalReport = {
    summary: guardianVerdict.summary,
    planningMode: state.planningMode,
    discoveries: state.discoveries,
    proposedActions: state.proposedActions,
    guardianVerdict,
    toolsExecuted: false,
  };
  const update = await appendAgentCheckpoint(
    state,
    'guardian',
    'Verified evidence grounding, step limits, and approval flags.',
    guardianVerdict.summary,
    { guardianVerdict, status, finalReport },
    supabase
  );

  const { error } = await supabase
    .from('workflow_executions')
    .update({
      status,
      final_report: finalReport,
      completed_at: new Date().toISOString(),
      error_message: guardianVerdict.approved ? null : guardianVerdict.issues.join('; ').slice(0, 1000),
    })
    .eq('id', state.workflowExecutionId)
    .eq('user_id', state.userId);
  if (error) handleDbError(error, 'workflow_execution');
  return update;
}

const graphBuilder = new StateGraph(WorkflowState)
  .addNode('orchestrator', orchestratorNode)
  .addNode('discovery', discoveryNode)
  .addNode('execution', executionNode)
  .addNode('guardian', guardianNode)
  .addNode('toolExecution', toolExecutionNode)
  .addEdge(START, 'orchestrator')
  .addConditionalEdges('orchestrator', (state) =>
    state.sourceItems.length > 0 && (state.mode === 'proactive' || state.plan.some((step) => step.assignedAgent === 'discovery'))
      ? 'discovery'
      : 'execution'
  )
  .addEdge('discovery', 'execution')
  .addEdge('execution', 'guardian')
  .addConditionalEdges('guardian', (state) => state.guardianVerdict?.approved ? 'toolExecution' : END)
  .addEdge('toolExecution', END);

const workflowGraph = graphBuilder.compile({ checkpointer: memorySaver });

export async function runWorkflowGraph(
  userId: string,
  supabase: SupabaseClient,
  workflow: { id: string; goal: string; mode: 'reactive' | 'proactive' | 'recovery'; maxSteps: number }
): Promise<void> {
  const maxSteps = Math.max(1, Math.min(workflow.maxSteps, MAX_AGENT_STEPS));
  const initialState: VikiiiWorkflowState = {
    workflowExecutionId: workflow.id,
    userId,
    mode: workflow.mode,
    goal: workflow.goal,
    maxSteps,
    stepCount: 1,
    sourceItems: [],
    plan: [],
    planningMode: 'fallback',
    discoveries: [],
    proposedActions: [],
    guardianVerdict: null,
    status: 'running',
    finalReport: null,
    toolResults: [],
  };

  try {
    await workflowGraph.invoke(initialState, {
      configurable: { thread_id: workflow.id, supabase },
      recursionLimit: 8,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 1000) : 'Unknown workflow graph failure';
    const { error: updateError } = await supabase
      .from('workflow_executions')
      .update({
        status: 'failed',
        error_message: message,
        completed_at: new Date().toISOString(),
        checkpoint_state: { version: 1, status: 'failed', error: message },
      })
      .eq('id', workflow.id)
      .eq('user_id', userId);
    if (updateError) handleDbError(updateError, 'workflow_execution');
    await supabase.from('workflow_steps').insert({
      user_id: userId,
      workflow_execution_id: workflow.id,
      step_index: maxSteps,
      event_type: 'agent_graph_failed',
      agent_name: 'system',
      status: 'failed',
      action_summary: 'The agent graph stopped after an error.',
      result_summary: message,
    });
  }
}

export async function claimQueuedWorkflow(
  userId: string,
  supabase: SupabaseClient,
  workflowId: string
): Promise<{ id: string; goal: string; mode: 'reactive' | 'proactive' | 'recovery'; maxSteps: number }> {
  const { data, error } = await supabase
    .from('workflow_executions')
    .update({ status: 'running', started_at: new Date().toISOString(), error_message: null })
    .eq('id', workflowId)
    .eq('user_id', userId)
    .eq('status', 'queued')
    .select('id, goal, mode, max_steps')
    .maybeSingle();
  if (error) handleDbError(error, 'workflow_execution');
  if (!data) throw new ConflictError('Workflow is not queued or has already started');

  return {
    id: data.id as string,
    goal: data.goal as string,
    mode: data.mode as 'reactive' | 'proactive' | 'recovery',
    maxSteps: Number(data.max_steps ?? 25),
  };
}

export async function ensureWorkflowExists(userId: string, supabase: SupabaseClient, workflowId: string) {
  const { data, error } = await supabase
    .from('workflow_executions')
    .select('id')
    .eq('id', workflowId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) handleDbError(error, 'workflow_execution');
  if (!data) throw new NotFoundError('Workflow execution not found');
}
