import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { setAuthToken } from '../lib/api';

describe('App authentication and baseline smoke tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAuthToken(null);
  });

  it('shows sign-in panel initially and allows accessing the public baseline demo', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/health')) {
        return new Response(JSON.stringify({ status: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/plan')) {
        return new Response(
          JSON.stringify({
            sessions: [
              {
                topic: 'Newtonian Mechanics',
                start_minute: 0,
                minutes: 15,
                reason: 'Highest eligible estimated gain.',
              },
            ],
            unused_minutes: 5,
            deferred: ['Rigid Body Dynamics'],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('API Online')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: /Sign In to Your Workspace/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Baseline \/api\/plan Demo/i }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Newtonian Mechanics' })).toBeInTheDocument();
    });
  });

  it('signs in, loads protected dashboard, and clears session on logout', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/health')) {
        return new Response(JSON.stringify({ status: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/auth/login')) {
        return new Response(
          JSON.stringify({
            username: 'student01',
            access_token: 'a'.repeat(43),
            token_type: 'bearer',
            expires_at: Math.floor(Date.now() / 1000) + 3600,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/courses') || url.endsWith('/api/students')) {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.includes('/api/ai/status')) {
        return new Response(
          JSON.stringify({
            provider: 'disabled',
            private_generation: false,
            dense: true,
            reranker: false,
            local_available: null,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/api/auth/logout')) {
        return new Response(null, { status: 204 });
      }
      return new Response('Not Found', { status: 404 });
    });

    render(<App />);

    await user.type(screen.getByLabelText(/Username/i), 'student01');
    await user.type(screen.getByLabelText(/Passphrase/i), 'correct horse battery staple');
    const submitBtn = screen
      .getAllByRole('button', { name: /^Sign In$/i })
      .find((btn) => btn.getAttribute('type') === 'submit');
    expect(submitBtn).toBeDefined();
    await user.click(submitBtn!);

    await waitFor(() => {
      expect(screen.getByText(/Create or Select a Course to Begin/i)).toBeInTheDocument();
      expect(screen.getByLabelText(/Log out/i)).toBeInTheDocument();
    });

    await user.click(screen.getByLabelText(/Log out/i));
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /Sign In to Your Workspace/i })).toBeInTheDocument();
    });
  });

  it('shows honest offline status when backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/API Offline/i)).toBeInTheDocument();
    });
  });
});
