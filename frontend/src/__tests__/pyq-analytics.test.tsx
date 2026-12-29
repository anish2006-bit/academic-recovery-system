import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PyqAnalyticsView } from '../components/PyqAnalyticsView';

describe('PyqAnalyticsView marks verification badges', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('displays per-paper extracted marks vs full_marks with exact, inferred, and mismatch badges', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          coverage: [
            {
              document_id: 1,
              questions: 5,
              unparsed_lines: 2,
              full_marks: 30,
              parsed_marks: 30,
              observed_marks: 30,
              inferred_marks: 0,
              warnings: [],
            },
            {
              document_id: 2,
              questions: 6,
              unparsed_lines: 4,
              full_marks: 40,
              parsed_marks: 40,
              observed_marks: 30,
              inferred_marks: 10,
              warnings: [{ code: 'marks_inferred', expected: 40, parsed: 40, difference: 0 }],
            },
            {
              document_id: 3,
              questions: 4,
              unparsed_lines: 7,
              full_marks: 40,
              parsed_marks: 32,
              observed_marks: 32,
              inferred_marks: 0,
              warnings: [{ code: 'full_marks_mismatch', expected: 40, parsed: 32, difference: -8 }],
            },
          ],
          questions: [],
          frequency: {},
          known_marks: {},
          weighted_counts: {},
          papers: 3,
          missing_marks: 1,
          missing_year: 0,
          unmatched: 0,
          warning: 'Historical sample only.',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <PyqAnalyticsView
        course={{ id: 1, name: 'PH31201 Quantum Mechanics' }}
        documents={[
          { id: 1, source: 'qm pyq 4.pdf', kind: 'exam', year: 2023, pages: 1, empty_pages: [], chunks: 1 },
          { id: 2, source: 'qm pyq 3.pdf', kind: 'exam', year: 2023, pages: 2, empty_pages: [], chunks: 2 },
          { id: 3, source: 'qm pyq.pdf', kind: 'exam', year: 2024, pages: 1, empty_pages: [], chunks: 1 },
        ]}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('qm pyq 4.pdf')).toBeInTheDocument();
      expect(screen.getByText('qm pyq 3.pdf')).toBeInTheDocument();
      expect(screen.getByText('qm pyq.pdf')).toBeInTheDocument();
    });

    expect(screen.getByText('Exact match')).toBeInTheDocument();
    expect(screen.getByText('Marks inferred')).toBeInTheDocument();
    expect(screen.getByText('Mismatch (-8)')).toBeInTheDocument();
    expect(screen.getByText('(30 observed, 10 inferred)')).toBeInTheDocument();
  });
});
