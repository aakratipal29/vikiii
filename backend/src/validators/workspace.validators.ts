import { z } from 'zod';

const priorityEnum = z.enum(['low', 'medium', 'high', 'urgent']);
const taskStatusEnum = z.enum([
  'todo',
  'in_progress',
  'awaiting_approval',
  'completed',
  'blocked',
  'cancelled',
]);

export const createProjectSchema = z
  .object({
    name: z.string().trim().min(1, 'Project name is required').max(120),
    description: z.string().trim().max(1000).nullable().optional(),
    domain: z.string().trim().min(1).max(60).default('general'),
    color: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a hex code')
      .default('#4F46E5'),
  })
  .strict();

export const updateProjectSchema = createProjectSchema
  .partial()
  .extend({
    status: z.enum(['active', 'completed', 'archived']).optional(),
  })
  .strict();

export const createTaskSchema = z
  .object({
    title: z.string().trim().min(1, 'Task title is required').max(200),
    description: z.string().trim().max(4000).nullable().optional(),
    projectId: z.string().uuid().nullable().optional(),
    priority: priorityEnum.default('medium'),
    status: taskStatusEnum.default('todo'),
    dueAt: z.string().datetime({ offset: true }).nullable().optional(),
    reminderAt: z.string().datetime({ offset: true }).nullable().optional(),
    evidenceSummary: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

export const updateTaskSchema = createTaskSchema.partial().strict();

export const updateDiscoverySchema = z
  .object({
    status: z.enum(['open', 'converted_to_task', 'resolved', 'dismissed']).optional(),
    title: z.string().trim().min(1).max(200).optional(),
    priority: priorityEnum.optional(),
    suggestedAction: z.string().trim().min(1).max(500).optional(),
  })
  .strict();

export const createAutomationSchema = z
  .object({
    name: z.string().trim().min(1, 'Automation name is required').max(120),
    description: z.string().trim().max(1000).nullable().optional(),
    triggerType: z.enum([
      'schedule',
      'file_upload',
      'note_change',
      'email_sync',
      'calendar_sync',
    ]),
    cronExpression: z.string().trim().max(100).nullable().optional(),
    goalTemplate: z.string().trim().min(1, 'Goal template is required').max(2000),
    enabled: z.boolean().default(true),
  })
  .strict();

export const updateAutomationSchema = createAutomationSchema.partial().strict();

export const decideApprovalSchema = z
  .object({
    editedPayload: z.record(z.unknown()).optional(),
    decisionNote: z.string().trim().max(1000).optional(),
  })
  .strict();

export const createMemorySchema = z
  .object({
    category: z.enum(['user', 'project', 'execution']),
    key: z.string().trim().min(1, 'Memory key is required').max(160),
    content: z.record(z.unknown()),
    projectId: z.string().uuid().nullable().optional(),
    isUserConfirmed: z.boolean().default(true),
  })
  .strict();

export const updateMemorySchema = z
  .object({
    key: z.string().trim().min(1).max(160).optional(),
    content: z.record(z.unknown()).optional(),
    isUserConfirmed: z.boolean().optional(),
  })
  .strict();

export const createNoteSchema = z
  .object({
    title: z.string().trim().min(1, 'Note title is required').max(200),
    content: z.string().trim().min(1, 'Note content is required').max(50000),
  })
  .strict();

export const updateNoteSchema = createNoteSchema.partial().strict();

export const createWorkflowSchema = z
  .object({
    goal: z.string().trim().min(3, 'Please describe your goal').max(4000),
    mode: z.enum(['reactive', 'proactive']).default('reactive'),
  })
  .strict();
