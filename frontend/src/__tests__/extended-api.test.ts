import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  aiSearchCourseDocuments,
  autoPlanCourse,
  compareCoursePlans,
  compareCourseSources,
  deleteCourseDocument,
  fetchPyqHistory,
  gradeDiagnosticQuestion,
  patchCourse,
  patchCourseTopic,
  reanalyseCourse,
} from '../lib/api';

describe('extended course and AI API contracts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('sends course PATCH and document DELETE cleanly including 204 responses', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 1, name: 'Mechanics II', exam_at: null, daily_minutes: 90 }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    const updated = await patchCourse(1, { name: 'Mechanics II', daily_minutes: 90 });
    expect(updated.daily_minutes).toBe(90);
    await deleteCourseDocument(1, 5);
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/api/courses/1/documents/5',
      expect.objectContaining({ method: 'DELETE' }),
    );
  });

  it('encodes topic names on PATCH, passes PYQ years/pattern, and calls compare/diagnostics', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            nodes: [{ name: 'Angular Momentum', requires: ['Force'] }],
            edges: [['Force', 'Angular Momentum']],
            order: ['Force', 'Angular Momentum'],
            missing: [],
            closure: { 'Angular Momentum': ['Force'] },
            path: [],
            reasons: { 'Angular Momentum': { Force: 'Torque uses force' } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            coverage: [{ document_id: 1, questions: 2, unparsed_lines: 1 }],
            questions: [],
            frequency: {},
            known_marks: {},
            weighted_counts: {},
            papers: 1,
            missing_marks: 0,
            missing_year: 0,
            unmatched: 0,
            warning: 'Historical sample only.',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            correct: true,
            rubric: 'Force is measured in newtons.',
            mastery: {
              topic_id: 1,
              correct: 1,
              incorrect: 0,
              beta_mean: 0.67,
              beta_sd: 0.24,
              bkt: 0.55,
              weak: false,
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ equal: { runtime_ms: 0.5, constraint_violations: 0, utilization_pct: 100, allocation: { sessions: [], utility: 1, deferred: {}, unused: 0, disruption: 0 } } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    await patchCourseTopic(1, 'Work Energy', {
      name: 'Angular Momentum',
      requires: ['Force'],
      reasons: { Force: 'Torque uses force' },
    });
    expect(fetchMock.mock.calls[0][0]).toBe('/api/courses/1/graph/Work%20Energy');

    await fetchPyqHistory(1, { years: [2023, 2025], pattern: 'parenthesized' });
    expect(fetchMock.mock.calls[1][0]).toBe(
      '/api/courses/1/pyq?pattern=parenthesized&years=2023&years=2025',
    );

    const graded = await gradeDiagnosticQuestion(1, 3, { student: 's1', choice: 1 });
    expect(graded.correct).toBe(true);

    await compareCoursePlans(
      1,
      {
        student: 's1',
        available_minutes: 60,
        break_minutes: 0,
        revision_minutes: 0,
        penalty: 0,
        topics: [
          {
            name: 'Force',
            weight: 10,
            mastery: 0,
            minutes: 30,
            requires: [],
            rate: 0.02,
            available: true,
            deadline: 60,
          },
        ],
      },
      15,
    );
    expect(fetchMock.mock.calls[3][0]).toBe('/api/courses/1/compare?lost_minutes=15');

    await aiSearchCourseDocuments(1, { text: 'force', mode: 'hybrid', kind: 'exam', year: 2024 });
    expect(fetchMock.mock.calls[4][0]).toBe('/api/courses/1/ai/search');
  });

  it('calls reanalyse, auto-plan, and compare-sources endpoints cleanly', async () => {
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            checks: [],
            concepts: [],
            graph: { nodes: [], edges: [], order: [], missing: [], closure: {}, path: [] },
            suggestions: [],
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
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            plan_id: 7,
            elapsed: 0,
            remaining: 120,
            before: [],
            after: [],
            completed: [],
            event: null,
            allocation: { sessions: [], utility: 12.5, deferred: {}, unused: 15, disruption: 0 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ status: 'supported', hits: [], missing: [] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const report = await reanalyseCourse(3, { student: 'alice', limit: 20, save_topics: false });
    expect(report.method).toBe('TF-IDF');
    expect(fetchMock.mock.calls[0][0]).toBe('/api/courses/3/reanalyse');

    const plan = await autoPlanCourse(3, {
      student: 'alice',
      available_minutes: 120,
      algorithm: 'marginal',
    });
    expect(plan.plan_id).toBe(7);
    expect(fetchMock.mock.calls[1][0]).toBe('/api/courses/3/auto-plan');

    const cmp = await compareCourseSources(3, { text: 'perturbation', mode: 'bm25', k: 5 });
    expect(cmp.status).toBe('supported');
    expect(fetchMock.mock.calls[2][0]).toBe('/api/courses/3/compare-sources');
  });
});
