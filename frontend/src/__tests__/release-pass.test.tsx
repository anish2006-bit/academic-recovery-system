import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiTutorView } from '../components/AiTutorView';
import { KnowledgeGraphView } from '../components/KnowledgeGraphView';
import { RevisionExportPanel } from '../components/RevisionExportPanel';

describe('Release pass UI checks', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders isolated nodes in grid/graph modes and loads evidence-backed suggestions without inventing edges', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          checks: [],
          concepts: [],
          graph: {
            nodes: [
              { name: 'Hydrogen Atom', requires: [] },
              { name: 'Perturbation Theory', requires: [] },
            ],
            edges: [],
            order: ['Hydrogen Atom', 'Perturbation Theory'],
            missing: [],
            closure: { 'Hydrogen Atom': [], 'Perturbation Theory': [] },
            path: [],
          },
          suggestions: [
            {
              parent: 'Hydrogen Atom',
              child: 'Perturbation Theory',
              confidence: 0.85,
              explanation: 'Perturbation theory requires Hydrogen Atom eigenstates.',
              source: { document_id: 2, kind: 'notes', page: 4 },
            },
          ],
          history: {
            coverage: [],
            questions: [],
            frequency: {},
            known_marks: {},
            weighted_counts: {},
            papers: 0,
            missing_marks: 0,
            missing_year: 0,
            unmatched: 0,
            warning: 'Sample',
          },
          connections: [],
          targets: [],
          mastery_known: [],
          method: 'TF-IDF',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <KnowledgeGraphView
        course={{ id: 1, name: 'PH31201 Quantum Mechanics' }}
        studentId="alice"
        graph={{
          nodes: [
            { name: 'Hydrogen Atom', requires: [] },
            { name: 'Perturbation Theory', requires: [] },
          ],
          edges: [],
          order: ['Hydrogen Atom', 'Perturbation Theory'],
          missing: [],
          closure: { 'Hydrogen Atom': [], 'Perturbation Theory': [] },
          path: [],
        }}
        mastery={null}
        documents={[
          { id: 2, source: 'QM_Notes_8.pdf', kind: 'notes', year: null, pages: 95, empty_pages: [], chunks: 10 },
        ]}
        onGraphUpdated={vi.fn()}
        onRefreshGraphAndMastery={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(
      screen.getByText(/No prerequisite links saved yet/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Grid/i }));
    expect(screen.getAllByText('No prerequisites linked').length).toBe(2);

    await user.click(screen.getByRole('button', { name: /Find Suggestions/i }));
    await waitFor(() => {
      expect(screen.getByText(/85% confidence/i)).toBeInTheDocument();
      expect(screen.getByText(/QM_Notes_8\.pdf, p\.4/i)).toBeInTheDocument();
    });
  });

  it('clearly distinguishes extractive fallback from unavailable provider and local AI in AiTutorView', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: 'extractive',
          sources: [
            { document_id: 1, source: 'QM_A2.pdf', page: 1, start: 0, text: 'Perturbation theory example.', score: 0.9 },
          ],
          items: [],
          tokens: null,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <AiTutorView
        course={{ id: 1, name: 'PH31201 Quantum Mechanics' }}
        studentId="alice"
        graph={null}
        aiStatus={{
          provider: 'disabled',
          private_generation: false,
          dense: true,
          reranker: false,
          local_available: null,
        }}
        onRefreshAiStatus={vi.fn().mockResolvedValue(undefined)}
      />,
    );

    expect(screen.getByText(/Extractive fallback only/i)).toBeInTheDocument();
    expect(screen.getByText(/Smart search ready/i)).toBeInTheDocument();

    await user.type(screen.getByPlaceholderText(/Ask a question grounded/i), 'perturbation');
    await user.click(screen.getByRole('button', { name: /^Ask$/i }));

    await waitFor(() => {
      expect(screen.getByText(/Extractive fallback \(no AI model\)/i)).toBeInTheDocument();
    });
  });

  it('preserves PDF unavailable fallback notice when loading .tex fallback in RevisionExportPanel', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: 'Offline Tectonic compilation unavailable' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response('\\documentclass{article}\\begin{document}Hydrogen Atom\\end{document}', {
          status: 200,
          headers: { 'Content-Type': 'application/x-tex' },
        }),
      );

    render(
      <RevisionExportPanel
        course={{ id: 1, name: 'PH31201 Quantum Mechanics' }}
        graph={{
          nodes: [{ name: 'Hydrogen Atom', requires: [] }],
          edges: [],
          order: ['Hydrogen Atom'],
          missing: [],
          closure: { 'Hydrogen Atom': [] },
          path: [],
        }}
      />,
    );

    await user.click(screen.getByRole('button', { name: /Download \.pdf/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Local PDF compilation is not enabled on this computer/i),
      ).toBeInTheDocument();
    });
  });
});
