import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { LandingPage } from './LandingPage';
import * as apiService from '../services/api';

describe('LandingPage', () => {
  it('renders Vikiii branding and live backend health status', async () => {
    vi.spyOn(apiService, 'fetchHealthStatus').mockResolvedValue({
      service: 'vikiii-backend',
      version: '0.1.0',
      status: 'ok',
      environment: 'test',
      uptimeSeconds: 12,
      timestamp: '2026-12-05T13:00:00.000Z',
      integrations: {
        supabaseConfigured: false,
        geminiConfigured: false,
        googleOAuthConfigured: false,
        webSearchConfigured: false,
        redisConfigured: false,
        backgroundWorkerConfigured: false,
      },
    });

    render(
      <MemoryRouter>
        <AuthProvider>
          <LandingPage />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(
      screen.getByText('The AI that makes sure nothing slips through.')
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/Backend Connected \(test\)/i)).toBeInTheDocument();
    });
  });
});
