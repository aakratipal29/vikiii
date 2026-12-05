import { z } from 'zod';

export const AgentNameSchema = z.enum(['orchestrator', 'discovery', 'execution', 'guardian']);
export const ActionTypeSchema = z.enum([
  'analyze_sources',
  'create_task',
  'create_reminder',
  'draft_email',
  'send_email',
  'calendar_write',
  'research',
  'no_action',
]);
export const RiskLevelSchema = z.enum(['low', 'medium', 'high', 'critical']);

export const PlanStepSchema = z.object({
  id: z.string().min(1).max(48),
  title: z.string().trim().min(1).max(160),
  assignedAgent: z.enum(['discovery', 'execution', 'guardian']),
  actionType: ActionTypeSchema,
  riskLevel: RiskLevelSchema,
  requiresApproval: z.boolean(),
}).strict();
export const PlanSchema = z.object({ steps: z.array(PlanStepSchema).min(1).max(12) }).strict();

export const DiscoveryProposalSchema = z.object({
  id: z.string().min(1),
  sourceItemId: z.string().uuid(),
  discoveryType: z.enum(['deadline', 'promised_followup', 'note_task']),
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(1000),
  sourceReference: z.string().min(1).max(300),
  evidenceExcerpt: z.string().min(16).max(1000),
  deadlineAt: z.string().datetime({ offset: true }).nullable(),
  confidence: z.number().min(0).max(1),
  suggestedAction: z.string().min(1).max(500),
}).strict();

export const ActionProposalSchema = z.object({
  id: z.string().min(1),
  actionType: ActionTypeSchema,
  summary: z.string().min(1).max(500),
  sourceItemId: z.string().uuid().nullable(),
  evidenceExcerpt: z.string().max(1000).nullable(),
  riskLevel: RiskLevelSchema,
  requiresApproval: z.boolean(),
  status: z.enum(['proposed', 'awaiting_approval', 'blocked']),
}).strict();

export const GuardianVerdictSchema = z.object({
  approved: z.boolean(),
  issues: z.array(z.string().max(300)).max(20),
  verifiedDiscoveryIds: z.array(z.string()).max(50),
  summary: z.string().min(1).max(800),
}).strict();

export type PlanStep = z.infer<typeof PlanStepSchema>;
export type DiscoveryProposal = z.infer<typeof DiscoveryProposalSchema>;
export type ActionProposal = z.infer<typeof ActionProposalSchema>;
export type GuardianVerdict = z.infer<typeof GuardianVerdictSchema>;

export interface SourceContext {
  id: string;
  itemType: 'document' | 'note' | 'email' | 'calendar_event' | 'web_page';
  title: string;
  extractedText: string;
  createdAt: string;
}
