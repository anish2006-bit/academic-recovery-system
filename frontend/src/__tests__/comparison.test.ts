import { describe, expect, it } from 'vitest';
import { comparePlanSnapshots } from '../lib/comparison';
import { countQueryMatches, isPageEmpty, splitHighlightSegments } from '../lib/search';
import { PlanSnapshot } from '../types/api';

describe('plan comparison and PDF search helpers', () => {
  it('computes deltas and newly deferred topics between snapshots', () => {
    const prev: PlanSnapshot = {
      id: 'p1',
      label: 'Initial',
      createdAt: '10:00',
      availableMinutes: 30,
      requestTopics: [
        { name: 'Mechanics', weight: 1, mastery: 0, minutes: 15, requires: [] },
        { name: 'Brackets', weight: 10, mastery: 0, minutes: 15, requires: ['Mechanics'] },
      ],
      plan: {
        sessions: [
          { topic: 'Mechanics', start_minute: 0, minutes: 15, reason: 'r1' },
          { topic: 'Brackets', start_minute: 15, minutes: 15, reason: 'r2' },
        ],
        unused_minutes: 0,
        deferred: [],
      },
    };

    const next: PlanSnapshot = {
      id: 'p2',
      label: 'Replanned',
      createdAt: '10:05',
      availableMinutes: 19,
      missedMinutes: 11,
      requestTopics: prev.requestTopics,
      plan: {
        sessions: [{ topic: 'Mechanics', start_minute: 0, minutes: 15, reason: 'r1' }],
        unused_minutes: 4,
        deferred: ['Brackets'],
      },
    };

    const diff = comparePlanSnapshots(prev, next);
    expect(diff.availableDelta).toBe(-11);
    expect(diff.scheduledDelta).toBe(-15);
    expect(diff.unusedDelta).toBe(4);
    expect(diff.newlyDeferred).toEqual(['Brackets']);
    expect(diff.newlyCleared).toEqual([]);
  });

  it('detects empty PDF pages and highlights search matches case-insensitively', () => {
    expect(isPageEmpty({ page: 1, text: '   \n\t ' })).toBe(true);
    expect(isPageEmpty({ page: 2, text: 'Lagrangian Dynamics' })).toBe(false);
    expect(countQueryMatches('Energy and kinetic energy', 'energy')).toBe(2);

    const segments = splitHighlightSegments('Euler-Lagrange equation', 'lagrange');
    expect(segments).toEqual([
      { text: 'Euler-', isMatch: false },
      { text: 'Lagrange', isMatch: true },
      { text: ' equation', isMatch: false },
    ]);
  });
});
