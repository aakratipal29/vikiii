import { extractEvidenceCandidates } from '../services/sourceIntelligence.service.js';
import { GuardianVerdictSchema, type ActionProposal, type DiscoveryProposal, type GuardianVerdict, type PlanStep, type SourceContext } from './contracts.js';

const EXTERNAL_WRITE_ACTIONS = new Set(['send_email', 'calendar_write']);

export function reviewWorkflow(
  plan: PlanStep[],
  discoveries: DiscoveryProposal[],
  actions: ActionProposal[],
  sources: SourceContext[],
  maxSteps: number
): GuardianVerdict {
  const issues: string[] = [];
  const verifiedDiscoveryIds: string[] = [];
  if (plan.length > maxSteps) issues.push('The plan exceeds the configured step limit.');

  for (const discovery of discoveries) {
    const source = sources.find((candidate) => candidate.id === discovery.sourceItemId);
    if (!source || !source.extractedText.includes(discovery.evidenceExcerpt)) {
      issues.push(`Discovery ${discovery.id.slice(0, 10)} lacks a matching source excerpt.`);
      continue;
    }
    if (discovery.deadlineAt) {
      const sourceDate = new Date(source.createdAt);
      const matchingDeadline = extractEvidenceCandidates(
        source.extractedText,
        Number.isNaN(sourceDate.getTime()) ? new Date() : sourceDate
      ).some((candidate) => candidate.evidenceExcerpt === discovery.evidenceExcerpt && candidate.deadlineAt === discovery.deadlineAt);
      if (!matchingDeadline) {
        issues.push(`Discovery ${discovery.id.slice(0, 10)} has a deadline that could not be verified from its excerpt.`);
        continue;
      }
    }
    verifiedDiscoveryIds.push(discovery.id);
  }

  for (const action of actions) {
    if (EXTERNAL_WRITE_ACTIONS.has(action.actionType) && !action.requiresApproval) {
      issues.push(`External action ${action.id} is missing a required approval gate.`);
    }
    if (action.riskLevel === 'critical' && action.status !== 'blocked') {
      issues.push(`Critical-risk action ${action.id} must remain blocked.`);
    }
  }

  return GuardianVerdictSchema.parse({
    approved: issues.length === 0,
    issues,
    verifiedDiscoveryIds,
    summary: issues.length === 0
      ? `Reviewed ${verifiedDiscoveryIds.length} evidence-backed discovery candidate(s) and ${actions.length} proposed action(s). No tools were executed.`
      : 'Guardian found items that need correction before the workflow can be reported as verified.',
  });
}
