import type {
  AnalyticsSummary,
  ApiSuccessResponse,
  ApprovalRequest,
  Automation,
  ConnectedAccountSummary,
  Discovery,
  MemoryCategory,
  MemoryItem,
  PriorityLevel,
  Project,
  SourceItem,
  Task,
  TaskStatus,
  WorkflowExecutionSummary,
  WorkflowStepEvent,
} from '@vikiii/shared';
import { apiClient } from './api';

export function extractApiErrorMessage(err: unknown, fallback = 'Request failed'): string {
  const apiErr = err as {
    response?: { data?: { error?: { code?: string; message?: string } } };
  };
  return apiErr?.response?.data?.error?.message || fallback;
}

export function isDatabaseUninitializedError(err: unknown): boolean {
  const apiErr = err as {
    response?: { data?: { error?: { code?: string } } };
  };
  return apiErr?.response?.data?.error?.code === 'DATABASE_NOT_INITIALIZED';
}

async function consumeWorkflowEventStream(
  workflowId: string,
  accessToken: string,
  signal: AbortSignal,
  onEvent: (event: string, payload: Record<string, unknown>) => void
): Promise<void> {
  const base = apiClient.defaults.baseURL ?? '/api/v1';
  const url = new URL(`${base.replace(/\/$/, '')}/events/stream?workflowId=${encodeURIComponent(workflowId)}`, window.location.origin);
  const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}`, Accept: 'text/event-stream' }, signal });
  if (!response.ok || !response.body) throw new Error(`Workflow event stream returned HTTP ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (!signal.aborted) {
    const { done, value } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    const messages = buffer.split(/\r?\n\r?\n/);
    buffer = messages.pop() ?? '';
    for (const message of messages) {
      let event = 'message';
      const data: string[] = [];
      for (const line of message.split(/\r?\n/)) {
        if (line.startsWith('event:')) event = line.slice(6).trim();
        if (line.startsWith('data:')) data.push(line.slice(5).trim());
      }
      if (!data.length) continue;
      try { onEvent(event, JSON.parse(data.join('\n')) as Record<string, unknown>); } catch { /* Ignore malformed frames. */ }
    }
  }
  await reader.cancel();
}

export const workspaceApi = {
  async streamWorkflowEvents(
    workflowId: string,
    accessToken: string,
    signal: AbortSignal,
    onEvent: (event: string, payload: Record<string, unknown>) => void
  ): Promise<void> {
    await consumeWorkflowEventStream(workflowId, accessToken, signal, onEvent);
  },
  // Projects
  async listProjects(): Promise<Project[]> {
    const res = await apiClient.get<ApiSuccessResponse<Project[]>>('/projects');
    return res.data.data;
  },
  async createProject(payload: {
    name: string;
    description?: string;
    domain?: string;
    color?: string;
  }): Promise<Project> {
    const res = await apiClient.post<ApiSuccessResponse<Project>>('/projects', payload);
    return res.data.data;
  },
  async deleteProject(id: string): Promise<void> {
    await apiClient.delete(`/projects/${id}`);
  },

  // Tasks
  async listTasks(params?: {
    status?: string;
    priority?: string;
    projectId?: string;
    search?: string;
  }): Promise<Task[]> {
    const res = await apiClient.get<ApiSuccessResponse<Task[]>>('/tasks', { params });
    return res.data.data;
  },
  async createTask(payload: {
    title: string;
    description?: string;
    projectId?: string | null;
    priority?: PriorityLevel;
    dueAt?: string | null;
  }): Promise<Task> {
    const res = await apiClient.post<ApiSuccessResponse<Task>>('/tasks', payload);
    return res.data.data;
  },
  async updateTask(
    id: string,
    payload: Partial<{
      title: string;
      description: string | null;
      status: TaskStatus;
      priority: PriorityLevel;
      projectId: string | null;
    }>
  ): Promise<Task> {
    const res = await apiClient.patch<ApiSuccessResponse<Task>>(`/tasks/${id}`, payload);
    return res.data.data;
  },
  async deleteTask(id: string): Promise<void> {
    await apiClient.delete(`/tasks/${id}`);
  },

  // Discoveries
  async listDiscoveries(status?: string): Promise<Discovery[]> {
    const res = await apiClient.get<ApiSuccessResponse<Discovery[]>>('/discoveries', {
      params: status ? { status } : undefined,
    });
    return res.data.data;
  },
  async updateDiscovery(
    id: string,
    payload: { status?: Discovery['status']; priority?: PriorityLevel; title?: string }
  ): Promise<Discovery> {
    const res = await apiClient.patch<ApiSuccessResponse<Discovery>>(`/discoveries/${id}`, payload);
    return res.data.data;
  },
  async convertDiscoveryToTask(id: string): Promise<{ discovery: Discovery; task: Task }> {
    const res = await apiClient.post<ApiSuccessResponse<{ discovery: Discovery; task: Task }>>(
      `/discoveries/${id}/convert`
    );
    return res.data.data;
  },

  // Automations
  async listAutomations(): Promise<Automation[]> {
    const res = await apiClient.get<ApiSuccessResponse<Automation[]>>('/automations');
    return res.data.data;
  },
  async createAutomation(payload: {
    name: string;
    description?: string;
    triggerType: Automation['triggerType'];
    cronExpression?: string;
    goalTemplate: string;
    enabled?: boolean;
  }): Promise<Automation> {
    const res = await apiClient.post<ApiSuccessResponse<Automation>>('/automations', payload);
    return res.data.data;
  },
  async updateAutomation(
    id: string,
    payload: Partial<{ enabled: boolean; name: string }>
  ): Promise<Automation> {
    const res = await apiClient.patch<ApiSuccessResponse<Automation>>(`/automations/${id}`, payload);
    return res.data.data;
  },
  async deleteAutomation(id: string): Promise<void> {
    await apiClient.delete(`/automations/${id}`);
  },

  // Approvals
  async listApprovals(status?: string): Promise<ApprovalRequest[]> {
    const res = await apiClient.get<ApiSuccessResponse<ApprovalRequest[]>>('/approvals', {
      params: status ? { status } : undefined,
    });
    return res.data.data;
  },
  async approveRequest(
    id: string,
    payload?: { editedPayload?: Record<string, unknown>; decisionNote?: string }
  ): Promise<ApprovalRequest> {
    const res = await apiClient.post<ApiSuccessResponse<ApprovalRequest>>(
      `/approvals/${id}/approve`,
      payload ?? {}
    );
    return res.data.data;
  },
  async rejectRequest(id: string, decisionNote?: string): Promise<ApprovalRequest> {
    const res = await apiClient.post<ApiSuccessResponse<ApprovalRequest>>(
      `/approvals/${id}/reject`,
      { decisionNote }
    );
    return res.data.data;
  },
  async explainApproval(id: string): Promise<ApprovalRequest> {
    const res = await apiClient.post<ApiSuccessResponse<ApprovalRequest>>(
      `/approvals/${id}/explain`
    );
    return res.data.data;
  },

  // Knowledge (documents & notes)
  async listDocuments(params?: { itemType?: string; search?: string }): Promise<SourceItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<SourceItem[]>>('/documents', { params });
    return res.data.data;
  },
  async uploadDocument(file: File): Promise<{
    item: SourceItem;
    deduplicated: boolean;
    discoveriesCreated: number;
    queuedAnalysis: boolean;
  }> {
    const formData = new FormData();
    formData.append('file', file);
    const res = await apiClient.post<
      ApiSuccessResponse<{
        item: SourceItem;
        deduplicated: boolean;
        discoveriesCreated: number;
        queuedAnalysis: boolean;
      }>
    >('/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data;
  },
  async analyzeSourceItem(id: string): Promise<{
    item: SourceItem;
    discoveriesCreated: number;
    duplicatesSkipped: number;
    analysisMethod?: 'gemini' | 'rules';
  }> {
    const res = await apiClient.post<
      ApiSuccessResponse<{
        item: SourceItem;
        discoveriesCreated: number;
        duplicatesSkipped: number;
        analysisMethod?: 'gemini' | 'rules';
      }>
    >(`/documents/${id}/analyze`);
    return res.data.data;
  },
  async createNote(payload: { title: string; content: string }): Promise<SourceItem & { queuedAnalysis?: boolean }> {
    const res = await apiClient.post<ApiSuccessResponse<SourceItem & { queuedAnalysis?: boolean }>>('/notes', payload);
    return res.data.data;
  },
  async deleteSourceItem(id: string): Promise<void> {
    await apiClient.delete(`/documents/${id}`);
  },

  // Memories
  async listMemories(category?: MemoryCategory): Promise<MemoryItem[]> {
    const res = await apiClient.get<ApiSuccessResponse<MemoryItem[]>>('/memories', {
      params: category ? { category } : undefined,
    });
    return res.data.data;
  },
  async createMemory(payload: {
    category: MemoryCategory;
    key: string;
    content: Record<string, unknown>;
  }): Promise<MemoryItem> {
    const res = await apiClient.post<ApiSuccessResponse<MemoryItem>>('/memories', payload);
    return res.data.data;
  },
  async deleteMemory(id: string): Promise<void> {
    await apiClient.delete(`/memories/${id}`);
  },

  // Workflows
  async listWorkflows(): Promise<WorkflowExecutionSummary[]> {
    const res = await apiClient.get<ApiSuccessResponse<WorkflowExecutionSummary[]>>('/workflows');
    return res.data.data;
  },
  async createWorkflow(payload: {
    goal: string;
    mode?: 'reactive' | 'proactive';
  }): Promise<WorkflowExecutionSummary> {
    const res = await apiClient.post<ApiSuccessResponse<WorkflowExecutionSummary>>(
      '/workflows',
      payload
    );
    return res.data.data;
  },
  async runWorkflow(id: string): Promise<WorkflowExecutionSummary> {
    const res = await apiClient.post<ApiSuccessResponse<WorkflowExecutionSummary>>(
      `/workflows/${id}/run`
    );
    return res.data.data;
  },
  async getWorkflowDetails(
    id: string
  ): Promise<{ workflow: WorkflowExecutionSummary; steps: WorkflowStepEvent[] }> {
    const res = await apiClient.get<
      ApiSuccessResponse<{ workflow: WorkflowExecutionSummary; steps: WorkflowStepEvent[] }>
    >(`/workflows/${id}`);
    return res.data.data;
  },
  async cancelWorkflow(id: string): Promise<WorkflowExecutionSummary> {
    const res = await apiClient.post<ApiSuccessResponse<WorkflowExecutionSummary>>(
      `/workflows/${id}/cancel`
    );
    return res.data.data;
  },

  // Analytics & Integrations
  async getAnalyticsSummary(): Promise<AnalyticsSummary> {
    const res = await apiClient.get<ApiSuccessResponse<AnalyticsSummary>>('/analytics/summary');
    return res.data.data;
  },
  async listIntegrations(): Promise<{
    accounts: ConnectedAccountSummary[];
    capabilities: { googleOAuthConfigured: boolean; webSearchProvider: string };
  }> {
    const res = await apiClient.get<
      ApiSuccessResponse<{
        accounts: ConnectedAccountSummary[];
        capabilities: { googleOAuthConfigured: boolean; webSearchProvider: string };
      }>
    >('/integrations');
    return res.data.data;
  },
  async getGoogleConnectUrl(provider: 'gmail' | 'google_calendar'): Promise<string> {
    const res = await apiClient.get<ApiSuccessResponse<{ authUrl: string }>>(
      `/integrations/${provider}/connect`
    );
    return res.data.data.authUrl;
  },
  async enableTestMode(
    provider: 'gmail' | 'google_calendar'
  ): Promise<{ syncedCount: number; mode: 'test_mode' }> {
    const res = await apiClient.post<
      ApiSuccessResponse<{ syncedCount: number; mode: 'test_mode' }>
    >(`/integrations/${provider}/test-mode`);
    return res.data.data;
  },
  async syncIntegration(
    provider: 'gmail' | 'google_calendar'
  ): Promise<{ syncedCount: number; mode: 'live' | 'test_mode' }> {
    const res = await apiClient.post<
      ApiSuccessResponse<{ syncedCount: number; mode: 'live' | 'test_mode' }>
    >(`/integrations/${provider}/sync`);
    return res.data.data;
  },
  async createGmailDraft(input: { to: string; subject: string; body: string }): Promise<{
    draftId: string;
    mode: 'live' | 'test_mode';
  }> {
    const res = await apiClient.post<
      ApiSuccessResponse<{ draftId: string; mode: 'live' | 'test_mode' }>
    >('/integrations/gmail/drafts', input);
    return res.data.data;
  },
  async disconnectIntegration(provider: string): Promise<void> {
    await apiClient.delete(`/integrations/${provider}`);
  },
};
