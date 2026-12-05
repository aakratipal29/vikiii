import { Annotation } from '@langchain/langgraph';
import type {
  ActionProposal,
  DiscoveryProposal,
  GuardianVerdict,
  PlanStep,
  SourceContext,
} from '../agents/contracts.js';
import type { WorkflowToolResult } from './workflowTools.service.js';

export const WorkflowState = Annotation.Root({
  workflowExecutionId: Annotation<string>(),
  userId: Annotation<string>(),
  mode: Annotation<'reactive' | 'proactive' | 'recovery'>(),
  goal: Annotation<string>(),
  maxSteps: Annotation<number>(),
  stepCount: Annotation<number>(),
  sourceItems: Annotation<SourceContext[]>(),
  plan: Annotation<PlanStep[]>(),
  planningMode: Annotation<'gemini' | 'fallback'>(),
  discoveries: Annotation<DiscoveryProposal[]>(),
  proposedActions: Annotation<ActionProposal[]>(),
  guardianVerdict: Annotation<GuardianVerdict | null>(),
  status: Annotation<'running' | 'completed' | 'failed' | 'needs_input' | 'awaiting_approval'>(),
  finalReport: Annotation<Record<string, unknown> | null>(),
  toolResults: Annotation<WorkflowToolResult[]>(),
});

export type VikiiiWorkflowState = typeof WorkflowState.State;
