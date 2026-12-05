import { ActionProposalSchema, type ActionProposal, type PlanStep, type DiscoveryProposal } from './contracts.js';

const ACTIONS_REQUIRING_APPROVAL = new Set(['send_email', 'calendar_write']);

export function proposeActions(
  plan: PlanStep[],
  discoveries: DiscoveryProposal[],
  goal: string
): ActionProposal[] {
  const proposals: ActionProposal[] = [];
  for (const discovery of discoveries) {
    proposals.push(ActionProposalSchema.parse({
      id: `task:${discovery.id}`,
      actionType: 'create_task',
      summary: `Review and possibly track: ${discovery.title}`,
      sourceItemId: discovery.sourceItemId,
      evidenceExcerpt: discovery.evidenceExcerpt,
      riskLevel: 'low',
      requiresApproval: false,
      status: 'proposed',
    }));
  }

  for (const step of plan) {
    if (!['create_reminder', 'draft_email', 'send_email', 'calendar_write', 'research'].includes(step.actionType)) {
      continue;
    }
    proposals.push(ActionProposalSchema.parse({
      id: `plan:${step.id}`,
      actionType: step.actionType,
      summary: step.actionType === 'research'
        ? `Research requested by the goal: ${goal.slice(0, 180)}`
        : step.title,
      sourceItemId: null,
      evidenceExcerpt: null,
      riskLevel: step.riskLevel,
      requiresApproval: step.requiresApproval || ACTIONS_REQUIRING_APPROVAL.has(step.actionType),
      status: ACTIONS_REQUIRING_APPROVAL.has(step.actionType) ? 'awaiting_approval' : 'proposed',
    }));
  }

  if (proposals.length === 0) {
    proposals.push({
      id: 'no_action',
      actionType: 'no_action',
      summary: 'No tool action was run in the agent architecture phase; this is a proposal-only workflow.',
      sourceItemId: null,
      evidenceExcerpt: null,
      riskLevel: 'low',
      requiresApproval: false,
      status: 'proposed',
    });
  }
  return proposals.slice(0, 50);
}
