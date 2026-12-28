import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from '../App';

describe('App integration smoke tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('loads a real plan from mocked API and supports missed-time replanning comparison', async () => {
    const user = userEvent.setup();
    let planCallCount = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.endsWith('/api/health')) {
        return new Response(JSON.stringify({ status: 'ok' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (url.endsWith('/api/plan')) {
        planCallCount += 1;
        if (planCallCount === 1) {
          return new Response(
            JSON.stringify({
              sessions: [
                {
                  topic: 'Newtonian Mechanics',
                  start_minute: 0,
                  minutes: 15,
                  reason: 'Highest eligible estimated gain. Weight 20, initial mastery 40%.',
                },
                {
                  topic: 'Newtonian Mechanics',
                  start_minute: 15,
                  minutes: 15,
                  reason: 'Highest eligible estimated gain. Weight 20, initial mastery 40%.',
                },
              ],
              unused_minutes: 5,
              deferred: ['Rigid Body Dynamics'],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(
          JSON.stringify({
            sessions: [
              {
                topic: 'Newtonian Mechanics',
                start_minute: 0,
                minutes: 15,
                reason: 'Highest eligible estimated gain. Weight 20, initial mastery 40%.',
              },
            ],
            unused_minutes: 5,
            deferred: ['Newtonian Mechanics', 'Rigid Body Dynamics'],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('API Online')).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Newtonian Mechanics' })).toBeInTheDocument();
    });

    expect(screen.getByText('Classical Mechanics Demo')).toBeInTheDocument();

    // Open Missed Time modal and replan
    await user.click(screen.getByRole('button', { name: /Missed Time\?/i }));
    await user.click(screen.getByRole('button', { name: /Keep Old Plan & Replan/i }));

    await waitFor(() => {
      expect(screen.getByText(/Plan Comparison: Previous vs Updated/i)).toBeInTheDocument();
    });
  });

  it('shows honest offline status without fabricating a plan when backend is unreachable', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText(/API Offline/i)).toBeInTheDocument();
      expect(screen.getByText(/Waiting for Local Backend API/i)).toBeInTheDocument();
    });
  });
});
