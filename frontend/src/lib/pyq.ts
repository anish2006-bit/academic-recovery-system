import { PyqHistoryResponse, PyqQuestion } from '../types/api';

export interface PyqYearFilterResult {
  questions: PyqQuestion[];
  frequency: Record<string, number>;
  knownMarks: Record<string, number>;
  weightedCounts: Record<string, number>;
  missingMarks: number;
  unmatched: number;
  groups: Array<{ group: number; questions: PyqQuestion[]; similarityMax: number }>;
}

export function extractDistinctYears(questions: PyqQuestion[]): number[] {
  const years = new Set<number>();
  for (const q of questions) {
    if (typeof q.year === 'number') years.add(q.year);
  }
  return Array.from(years).sort((a, b) => b - a);
}

/**
 * Re-aggregates backend PYQ questions when the user filters by specific years in the UI.
 * When no year filter is active, callers should display backend aggregates directly.
 */
export function filterPyqByYears(
  history: PyqHistoryResponse,
  selectedYears: number[],
  decay: number,
): PyqYearFilterResult {
  const active = new Set(selectedYears);
  const questions =
    selectedYears.length === 0
      ? history.questions
      : history.questions.filter((q) => q.year !== null && active.has(q.year));

  if (selectedYears.length === 0) {
    return {
      questions,
      frequency: history.frequency,
      knownMarks: history.known_marks,
      weightedCounts: history.weighted_counts,
      missingMarks: history.missing_marks,
      unmatched: history.unmatched,
      groups: groupSimilarQuestions(questions),
    };
  }

  const frequency: Record<string, number> = {};
  const knownMarks: Record<string, number> = {};
  const weightedCounts: Record<string, number> = {};
  let missingMarks = 0;
  let unmatched = 0;

  const latestYear = questions.reduce<number | null>(
    (max, q) => (q.year !== null && (max === null || q.year > max) ? q.year : max),
    null,
  );

  for (const q of questions) {
    if (q.marks === null) missingMarks += 1;
    if (!q.topic) {
      unmatched += 1;
      continue;
    }
    frequency[q.topic] = (frequency[q.topic] ?? 0) + 1;
    if (q.marks !== null) {
      knownMarks[q.topic] = (knownMarks[q.topic] ?? 0) + q.marks;
    }
    if (q.year !== null && latestYear !== null) {
      const weight = Math.pow(decay, latestYear - q.year);
      weightedCounts[q.topic] = Number(((weightedCounts[q.topic] ?? 0) + weight).toFixed(4));
    }
  }

  return {
    questions,
    frequency,
    knownMarks,
    weightedCounts,
    missingMarks,
    unmatched,
    groups: groupSimilarQuestions(questions),
  };
}

export function groupSimilarQuestions(
  questions: PyqQuestion[],
): Array<{ group: number; questions: PyqQuestion[]; similarityMax: number }> {
  const map = new Map<number, PyqQuestion[]>();
  for (const q of questions) {
    const list = map.get(q.group) ?? [];
    list.push(q);
    map.set(q.group, list);
  }
  return Array.from(map.entries())
    .map(([group, items]) => ({
      group,
      questions: items,
      similarityMax: items.reduce((max, item) => Math.max(max, item.similarity), 0),
    }))
    .sort((a, b) => b.questions.length - a.questions.length || a.group - b.group);
}

export function computeYearTrendSeries(
  questions: PyqQuestion[],
): Array<{ year: number; totalQuestions: number; totalKnownMarks: number }> {
  const map = new Map<number, { totalQuestions: number; totalKnownMarks: number }>();
  for (const q of questions) {
    if (q.year === null) continue;
    const entry = map.get(q.year) ?? { totalQuestions: 0, totalKnownMarks: 0 };
    entry.totalQuestions += 1;
    if (q.marks !== null) entry.totalKnownMarks += q.marks;
    map.set(q.year, entry);
  }
  return Array.from(map.entries())
    .map(([year, stats]) => ({ year, ...stats }))
    .sort((a, b) => a.year - b.year);
}
