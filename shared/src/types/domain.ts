export type TaskStatus =
  | 'todo'
  | 'in_progress'
  | 'awaiting_approval'
  | 'completed'
  | 'blocked'
  | 'cancelled';

export type PriorityLevel = 'low' | 'medium' | 'high' | 'urgent';

export type EpistemicLabel = 'confirmed' | 'ai_possibility' | 'recommendation';

export type DiscoveryType =
  | 'deadline'
  | 'unanswered_email'
  | 'calendar_conflict'
  | 'missing_document'
  | 'incomplete_requirement'
  | 'promised_followup'
  | 'note_task'
  | 'event_prep'
  | 'other';

export type DiscoveryStatus =
  | 'open'
  | 'converted_to_task'
  | 'resolved'
  | 'dismissed';

export type WorkflowStatus =
  | 'queued'
  | 'running'
  | 'awaiting_approval'
  | 'needs_input'
  | 'completed'
  | 'failed'
  | 'cancelled';

export type AgentName =
  | 'orchestrator'
  | 'discovery'
  | 'execution'
  | 'guardian'
  | 'recovery'
  | 'system';

export type ApprovalStatus =
  | 'pending'
  | 'approved'
  | 'edited'
  | 'rejected'
  | 'expired';

export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';

export type MemoryCategory = 'user' | 'project' | 'execution';

export interface WorkflowStepEvent {
  id: string;
  workflowExecutionId: string;
  stepIndex: number;
  eventType: string;
  agentName: AgentName;
  status: 'started' | 'completed' | 'failed' | 'waiting' | 'skipped';
  actionSummary: string;
  toolName?: string | null;
  resultSummary?: string | null;
  durationMs?: number | null;
  createdAt: string;
}

export interface WorkingHours {
  start: string;
  end: string;
}

export interface NotificationPreferences {
  email_digest: boolean;
  approval_alerts: boolean;
}

export interface AutomationPermissions {
  allow_internal_tasks: boolean;
  allow_internal_reminders: boolean;
  allow_email_drafts: boolean;
  require_approval_external_writes: boolean;
}

export interface UserProfile {
  id: string;
  email: string;
  fullName: string | null;
  timezone: string;
  workingHours: WorkingHours;
  notificationPreferences: NotificationPreferences;
  automationPermissions: AutomationPermissions;
  createdAt: string;
  updatedAt: string;
}

export interface AuthUser {
  id: string;
  email: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt?: number;
}

export interface AuthResponseData {
  user: AuthUser;
  profile: UserProfile | null;
  session: AuthTokens | null;
  requiresEmailConfirmation: boolean;
}

export interface Project {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  domain: string;
  color: string;
  status: 'active' | 'completed' | 'archived';
  createdAt: string;
  updatedAt: string;
}

export interface Task {
  id: string;
  userId: string;
  projectId: string | null;
  discoveryId: string | null;
  sourceItemId: string | null;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: PriorityLevel;
  dueAt: string | null;
  reminderAt: string | null;
  origin: 'user' | 'ai_discovered' | 'workflow';
  evidenceSummary: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Discovery {
  id: string;
  userId: string;
  sourceItemId: string | null;
  workflowExecutionId: string | null;
  title: string;
  description: string;
  discoveryType: DiscoveryType;
  epistemicLabel: EpistemicLabel;
  sourceReference: string;
  evidenceExcerpt: string;
  deadlineAt: string | null;
  priority: PriorityLevel;
  confidence: number;
  suggestedAction: string;
  requiresApproval: boolean;
  status: DiscoveryStatus;
  discoveredAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface Automation {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  triggerType: 'schedule' | 'file_upload' | 'note_change' | 'email_sync' | 'calendar_sync';
  cronExpression: string | null;
  goalTemplate: string;
  enabled: boolean;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastStatus: 'idle' | 'running' | 'succeeded' | 'failed';
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApprovalRequest {
  id: string;
  userId: string;
  workflowExecutionId: string | null;
  actionType: string;
  proposedAction: string;
  actionPayload: Record<string, unknown>;
  reason: string;
  sourceEvidence: string | null;
  expectedImpact: string;
  destinationResource: string;
  permissionsInvolved: string[];
  riskLevel: RiskLevel;
  status: ApprovalStatus;
  userEditedPayload: Record<string, unknown> | null;
  decisionNote: string | null;
  explanationResponse: string | null;
  decidedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MemoryItem {
  id: string;
  userId: string;
  projectId: string | null;
  category: MemoryCategory;
  key: string;
  content: Record<string, unknown>;
  provenance: string;
  confidence: number;
  isUserConfirmed: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SourceItem {
  id: string;
  userId: string;
  itemType: 'document' | 'note' | 'email' | 'calendar_event' | 'web_page';
  title: string;
  mimeType: string | null;
  fileSizeBytes: number | null;
  extractedText: string | null;
  summary: string | null;
  metadata: Record<string, unknown>;
  processingStatus: 'pending' | 'extracted' | 'analyzed' | 'failed';
  createdAt: string;
  updatedAt: string;
}

export interface ConnectedAccountSummary {
  id: string;
  provider: 'gmail' | 'google_calendar' | 'local_files' | 'notes' | 'web_research';
  providerAccountEmail: string | null;
  status: 'connected' | 'needs_reconnect' | 'disconnected' | 'error' | 'test_mode';
  scopes: string[];
  lastSyncedAt: string | null;
  lastError: string | null;
}

export interface WorkflowExecutionSummary {
  id: string;
  userId: string;
  mode: 'reactive' | 'proactive' | 'recovery';
  goal: string;
  status: WorkflowStatus;
  plan: Array<{ step: number; title: string; agent: AgentName; status: string }>;
  finalReport: Record<string, unknown> | null;
  errorMessage: string | null;
  stepCount: number;
  maxSteps: number;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface AnalyticsSummary {
  tasksCompleted: number;
  tasksPending: number;
  discoveriesOpen: number;
  discoveriesTotal: number;
  issuesDetected: number;
  workflowsCompleted: number;
  workflowsFailed: number;
  workflowsTotal: number;
  pendingApprovals: number;
  recoveryAttempts: number;
  estimatedTimeSavedMinutes: number;
  humanInterventionRate: number;
  workflowSuccessRate: number;
  workflowsAwaitingApproval: number;
  averageWorkflowDurationSeconds: number | null;
  timeSavingsBreakdown: Array<{
    actionCategory: string;
    executions: number;
    estimatedMinutes: number;
    actualReviewMinutes: number;
    savedMinutes: number;
  }>;
}
