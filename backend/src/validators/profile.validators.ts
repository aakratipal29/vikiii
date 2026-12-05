import { z } from 'zod';

const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const updateProfileSchema = z
  .object({
    fullName: z.string().trim().min(1).max(120).nullable().optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    workingHours: z
      .object({
        start: z.string().regex(timePattern, 'Working hours start must be HH:MM'),
        end: z.string().regex(timePattern, 'Working hours end must be HH:MM'),
      })
      .optional(),
    notificationPreferences: z
      .object({
        email_digest: z.boolean(),
        approval_alerts: z.boolean(),
      })
      .optional(),
    automationPermissions: z
      .object({
        allow_internal_tasks: z.boolean(),
        allow_internal_reminders: z.boolean(),
        allow_email_drafts: z.boolean(),
        // External writes must remain approval-gated by default; kept explicit in schema
        require_approval_external_writes: z.literal(true),
      })
      .optional(),
  })
  .strict();

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
