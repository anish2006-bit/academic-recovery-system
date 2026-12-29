import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PublicTutorPanel } from './PublicTutorPanel';

describe('PublicTutorPanel consent and isolation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('starts empty with unchecked consent and resets consent after submit', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: 'generated',
          excerpt: 'Force equals mass times acceleration.',
          tokens: 42,
          items: [
            {
              content: 'State Newton second law as $F = ma$.',
              answer: 'Acceleration is proportional to net force.',
              quotes: ['Force equals mass times acceleration.'],
              sources: [1],
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(<PublicTutorPanel />);

    const questionInput = screen.getByLabelText(/Question \(1–500/i);
    const passageInput = screen.getByLabelText(/Public passage/i);
    const consentBox = screen.getByRole('checkbox');

    expect(questionInput).toHaveValue('');
    expect(passageInput).toHaveValue('');
    expect(consentBox).not.toBeChecked();

    await user.type(questionInput, 'What is force?');
    await user.type(passageInput, 'Force equals mass times acceleration.');
    await user.click(consentBox);
    expect(consentBox).toBeChecked();

    await user.click(screen.getByRole('button', { name: /Send Public Exercise to Gemini/i }));

    await waitFor(() => {
      expect(screen.getByText(/status: generated/i)).toBeInTheDocument();
    });
    expect(consentBox).not.toBeChecked();

    const [, init] = fetchMock.mock.calls[0];
    expect(JSON.parse(init.body)).toEqual({
      question: 'What is force?',
      public_passage: 'Force equals mass times acceleration.',
      task: 'beginner',
      consent_public_gemini: true,
    });
  });

  it('resets consent even when the request fails', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ detail: 'Gemini disabled' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    render(<PublicTutorPanel />);
    await user.type(screen.getByLabelText(/Question \(1–500/i), 'Define work');
    await user.type(
      screen.getByLabelText(/Public passage/i),
      'Work is force times displacement along the direction of motion.',
    );
    const consentBox = screen.getByRole('checkbox');
    await user.click(consentBox);
    await user.click(screen.getByRole('button', { name: /Send Public Exercise to Gemini/i }));

    await waitFor(() => {
      expect(screen.getByText(/Gemini disabled/i)).toBeInTheDocument();
    });
    expect(consentBox).not.toBeChecked();
  });
});
