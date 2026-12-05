import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppRouter } from '../routes/AppRouter';
import { workspaceApi } from '../services/workspaceApi';

vi.mock('../context/AuthContext', () => ({
  AuthProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  useAuth: () => ({
    user: { id: 'user-1', email: 'demo@vikiii.ai' },
    profile: {
      id: 'user-1',
      email: 'demo@vikiii.ai',
      fullName: 'Demo User',
      timezone: 'UTC',
      workingHours: { start: '09:00', end: '17:00' },
      notificationPreferences: { email_digest: true, approval_alerts: true },
      automationPermissions: {
        allow_internal_tasks: true,
        allow_internal_reminders: true,
        allow_email_drafts: true,
        require_approval_external_writes: true,
      },
      createdAt: '',
      updatedAt: '',
    },
    accessToken: 'test-token',
    loading: false,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    refreshProfile: vi.fn(),
    updateProfile: vi.fn(),
  }),
}));

describe('Phase 3 Authenticated App Pages', () => {
  it('renders OverviewPage with real analytics summary inside AppLayout', async () => {
    vi.spyOn(workspaceApi, 'getAnalyticsSummary').mockResolvedValue({
      tasksCompleted: 4,
      tasksPending: 2,
      discoveriesOpen: 3,
      discoveriesTotal: 5,
      issuesDetected: 1,
      workflowsCompleted: 2,
      workflowsFailed: 0,
      workflowsTotal: 2,
      pendingApprovals: 1,
      recoveryAttempts: 0,
      estimatedTimeSavedMinutes: 45,
      humanInterventionRate: 50,
      workflowSuccessRate: 100,
      workflowsAwaitingApproval: 0,
      averageWorkflowDurationSeconds: 30,
      timeSavingsBreakdown: [],
    });
    vi.spyOn(workspaceApi, 'listDiscoveries').mockResolvedValue([]);
    vi.spyOn(workspaceApi, 'listTasks').mockResolvedValue([]);
    vi.spyOn(workspaceApi, 'listApprovals').mockResolvedValue([]);
    vi.spyOn(workspaceApi, 'listAutomations').mockResolvedValue([]);
    vi.spyOn(workspaceApi, 'listWorkflows').mockResolvedValue([]);

    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppRouter />
      </MemoryRouter>
    );

    expect(await screen.findByText('Workspace Overview')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('45')).toBeInTheDocument();
    });
    expect(screen.getByRole('heading', { name: 'Attention Radar' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Approval Center' })).toBeInTheDocument();
  });
});
