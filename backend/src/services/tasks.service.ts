import type { SupabaseClient } from '@supabase/supabase-js';
import type { Project, Task } from '@vikiii/shared';
import { handleDbError } from '../utils/dbError.js';
import { NotFoundError } from '../utils/errors.js';

function mapProject(row: Record<string, unknown>): Project {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    name: row.name as string,
    description: (row.description as string | null) ?? null,
    domain: row.domain as string,
    color: row.color as string,
    status: row.status as Project['status'],
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

function mapTask(row: Record<string, unknown>): Task {
  return {
    id: row.id as string,
    userId: row.user_id as string,
    projectId: (row.project_id as string | null) ?? null,
    discoveryId: (row.discovery_id as string | null) ?? null,
    sourceItemId: (row.source_item_id as string | null) ?? null,
    title: row.title as string,
    description: (row.description as string | null) ?? null,
    status: row.status as Task['status'],
    priority: row.priority as Task['priority'],
    dueAt: (row.due_at as string | null) ?? null,
    reminderAt: (row.reminder_at as string | null) ?? null,
    origin: row.origin as Task['origin'],
    evidenceSummary: (row.evidence_summary as string | null) ?? null,
    completedAt: (row.completed_at as string | null) ?? null,
    createdAt: row.created_at as string,
    updatedAt: row.updated_at as string,
  };
}

export async function listProjects(userId: string, supabase: SupabaseClient): Promise<Project[]> {
  const { data, error } = await supabase
    .from('projects')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) handleDbError(error, 'project');
  return (data ?? []).map((r) => mapProject(r as Record<string, unknown>));
}

export async function createProject(
  userId: string,
  supabase: SupabaseClient,
  input: { name: string; description?: string | null; domain: string; color: string }
): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .insert({
      user_id: userId,
      name: input.name,
      description: input.description ?? null,
      domain: input.domain,
      color: input.color,
    })
    .select('*')
    .single();
  if (error) handleDbError(error, 'project');
  return mapProject(data as Record<string, unknown>);
}

export async function updateProject(
  userId: string,
  supabase: SupabaseClient,
  projectId: string,
  input: Partial<{ name: string; description: string | null; domain: string; color: string; status: Project['status'] }>
): Promise<Project> {
  const { data, error } = await supabase
    .from('projects')
    .update(input)
    .eq('id', projectId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();
  if (error) handleDbError(error, 'project');
  if (!data) throw new NotFoundError('Project not found');
  return mapProject(data as Record<string, unknown>);
}

export async function deleteProject(
  userId: string,
  supabase: SupabaseClient,
  projectId: string
): Promise<void> {
  const { error } = await supabase
    .from('projects')
    .delete()
    .eq('id', projectId)
    .eq('user_id', userId);
  if (error) handleDbError(error, 'project');
}

export async function listTasks(
  userId: string,
  supabase: SupabaseClient,
  filters?: { status?: string; priority?: string; projectId?: string; search?: string }
): Promise<Task[]> {
  let query = supabase
    .from('tasks')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (filters?.status) query = query.eq('status', filters.status);
  if (filters?.priority) query = query.eq('priority', filters.priority);
  if (filters?.projectId) query = query.eq('project_id', filters.projectId);
  if (filters?.search) query = query.ilike('title', `%${filters.search}%`);

  const { data, error } = await query;
  if (error) handleDbError(error, 'task');
  return (data ?? []).map((r) => mapTask(r as Record<string, unknown>));
}

export async function createTask(
  userId: string,
  supabase: SupabaseClient,
  input: {
    title: string;
    description?: string | null;
    projectId?: string | null;
    priority: Task['priority'];
    status: Task['status'];
    dueAt?: string | null;
    reminderAt?: string | null;
    evidenceSummary?: string | null;
    origin?: Task['origin'];
    discoveryId?: string | null;
    sourceItemId?: string | null;
  }
): Promise<Task> {
  const { data, error } = await supabase
    .from('tasks')
    .insert({
      user_id: userId,
      discovery_id: input.discoveryId ?? null,
      source_item_id: input.sourceItemId ?? null,
      title: input.title,
      description: input.description ?? null,
      project_id: input.projectId ?? null,
      priority: input.priority,
      status: input.status,
      due_at: input.dueAt ?? null,
      reminder_at: input.reminderAt ?? null,
      evidence_summary: input.evidenceSummary ?? null,
      completed_at: input.status === 'completed' ? new Date().toISOString() : null,
      origin: input.origin ?? 'user',
    })
    .select('*')
    .single();
  if (error) handleDbError(error, 'task');
  return mapTask(data as Record<string, unknown>);
}

export async function updateTask(
  userId: string,
  supabase: SupabaseClient,
  taskId: string,
  input: Partial<{
    title: string;
    description: string | null;
    projectId: string | null;
    priority: Task['priority'];
    status: Task['status'];
    dueAt: string | null;
    reminderAt: string | null;
    evidenceSummary: string | null;
  }>
): Promise<Task> {
  const updates: Record<string, unknown> = {};
  if (input.title !== undefined) updates.title = input.title;
  if (input.description !== undefined) updates.description = input.description;
  if (input.projectId !== undefined) updates.project_id = input.projectId;
  if (input.priority !== undefined) updates.priority = input.priority;
  if (input.dueAt !== undefined) updates.due_at = input.dueAt;
  if (input.reminderAt !== undefined) updates.reminder_at = input.reminderAt;
  if (input.evidenceSummary !== undefined) updates.evidence_summary = input.evidenceSummary;
  if (input.status !== undefined) {
    updates.status = input.status;
    updates.completed_at = input.status === 'completed' ? new Date().toISOString() : null;
  }

  const { data, error } = await supabase
    .from('tasks')
    .update(updates)
    .eq('id', taskId)
    .eq('user_id', userId)
    .select('*')
    .maybeSingle();
  if (error) handleDbError(error, 'task');
  if (!data) throw new NotFoundError('Task not found');
  return mapTask(data as Record<string, unknown>);
}

export async function deleteTask(
  userId: string,
  supabase: SupabaseClient,
  taskId: string
): Promise<void> {
  const { error } = await supabase
    .from('tasks')
    .delete()
    .eq('id', taskId)
    .eq('user_id', userId);
  if (error) handleDbError(error, 'task');
}
