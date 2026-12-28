import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, recoverPlanSession, searchCourseDocuments } from '../lib/api';
import { buildOptimizePayload } from '../lib/optimizer';
import {
  computeYearTrendSeries,
  extractDistinctYears,
  filterPyqByYears,
} from '../lib/pyq';
import { PyqHistoryResponse } from '../types/api';

describe('PYQ analytics, optimizer validation and new API errors', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('filters PYQ questions by year and computes trend and similarity groups', () => {
    const history: PyqHistoryResponse = {
      questions: [
        {
          document_id: 1,
          page: 1,
          year: 2024,
          number: '1',
          text: 'Derive Euler-Lagrange equation',
          marks: 10,
          topic: 'Lagrangian Mechanics',
          similarity: 0.9,
          group: 1,
        },
        {
          document_id: 2,
          page: 1,
          year: 2023,
          number: '2',
          text: 'State Euler-Lagrange equation',
          marks: 5,
          topic: 'Lagrangian Mechanics',
          similarity: 0.78,
          group: 1,
        },
        {
          document_id: 2,
          page: 2,
          year: 2023,
          number: '3',
          text: 'Unmatched question',
          marks: null,
          topic: null,
          similarity: 0,
          group: 2,
        },
      ],
      frequency: { 'Lagrangian Mechanics': 2 },
      known_marks: { 'Lagrangian Mechanics': 15 },
      weighted_counts: { 'Lagrangian Mechanics': 1.8 },
      papers: 2,
      missing_marks: 1,
      missing_year: 0,
      unmatched: 1,
      warning: 'Historical sample only.',
    };

    expect(extractDistinctYears(history.questions)).toEqual([2024, 2023]);
    expect(computeYearTrendSeries(history.questions)).toEqual([
      { year: 2023, totalQuestions: 2, totalKnownMarks: 5 },
      { year: 2024, totalQuestions: 1, totalKnownMarks: 10 },
    ]);

    const only2023 = filterPyqByYears(history, [2023], 0.8);
    expect(only2023.questions).toHaveLength(2);
    expect(only2023.frequency).toEqual({ 'Lagrangian Mechanics': 1 });
    expect(only2023.knownMarks).toEqual({ 'Lagrangian Mechanics': 5 });
    expect(only2023.missingMarks).toBe(1);
    expect(only2023.unmatched).toBe(1);
  });

  it('rejects optimizer durations that are not multiples of 15 minutes', () => {
    const { payload, errors } = buildOptimizePayload({
      student: 'student-1',
      algorithm: 'dp',
      availableMinutesRaw: '60',
      breakMinutesRaw: '0',
      revisionMinutesRaw: '0',
      penaltyRaw: '1',
      topics: [
        {
          id: 't1',
          name: 'Force',
          weight: '10',
          masteryPercent: '20',
          minutes: '25',
          requires: [],
          rate: '0.02',
          available: true,
          deadline: '60',
        },
      ],
    });
    expect(payload).toBeNull();
    expect(errors.topics.t1[0]).toMatch(/multiple of 15/i);
  });

  it('maps HTTP 409 recovery conflicts and HTTP 503 hybrid unavailability cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: 'Report only the first pending session' }), {
        status: 409,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    try {
      await recoverPlanSession(1, { session_id: 99, status: 'missed' });
      throw new Error('Expected 409 error');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).kind).toBe('conflict');
      expect((err as ApiError).status).toBe(409);
    }

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(
        JSON.stringify({ detail: 'Configure a local model and optional dependencies' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    try {
      await searchCourseDocuments(1, 'force', { hybrid: true });
      throw new Error('Expected 503 error');
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      expect((err as ApiError).kind).toBe('unavailable');
      expect((err as ApiError).status).toBe(503);
    }
  });
});
