import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import { AppRouter } from '../routes/AppRouter';

describe('Auth & Protected Routes', () => {
  it('redirects unauthenticated /app visits to /login', async () => {
    render(
      <MemoryRouter initialEntries={['/app']}>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </MemoryRouter>
    );

    expect(await screen.findByText('Sign in to your workspace')).toBeInTheDocument();
  });

  it('validates login form inputs before submitting', async () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <AppRouter />
        </AuthProvider>
      </MemoryRouter>
    );

    const submit = await screen.findByRole('button', { name: 'Sign in' });
    fireEvent.click(submit);

    expect(await screen.findByText('Enter a valid email address')).toBeInTheDocument();
  });
});
