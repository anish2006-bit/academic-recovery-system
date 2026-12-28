import {
  EditableOptimizerTopic,
  GraphNode,
  MasteryProfile,
  OptimizeRequest,
  OptimizerAlgorithm,
  OptimizerTopicInput,
} from '../types/api';
import { BLOCK_MINUTES, percentToFraction } from './format';

export const ALGORITHM_META: Record<
  OptimizerAlgorithm,
  { label: string; short: string; summary: string }
> = {
  equal: {
    label: 'Equal Allocation',
    short: 'Equal',
    summary: 'Fills the least allocated eligible topic first in 15-minute blocks.',
  },
  priority: {
    label: 'Priority Greedy',
    short: 'Priority',
    summary: 'Ranks eligible topics by weight × remaining mastery gap.',
  },
  marginal: {
    label: 'Marginal Gain Greedy',
    short: 'Marginal',
    summary: 'Ranks contiguous sessions by added exponential saturation utility.',
  },
  dp: {
    label: 'Bounded Dynamic Programming',
    short: 'DP',
    summary: 'Enumerates discrete durations with beam pruning (512 states/stage).',
  },
};

/**
 * Syncs course graph nodes into editable optimizer topic rows while preserving
 * user-tuned weights, durations, rates, availability, and deadlines.
 */
export function syncOptimizerTopics(
  graphNodes: GraphNode[],
  existing: EditableOptimizerTopic[],
  masteryProfile: MasteryProfile | null,
  defaultDeadline: number,
): EditableOptimizerTopic[] {
  const byName = new Map(existing.map((item) => [item.name, item]));
  return graphNodes.map((node) => {
    const prev = byName.get(node.name);
    const storedBkt = masteryProfile?.topics[node.name]?.bkt;
    const defaultMastery = storedBkt !== undefined ? String(Math.round(storedBkt * 100)) : '25';
    return {
      id: prev?.id ?? `opt-${node.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      name: node.name,
      weight: prev?.weight ?? '15',
      masteryPercent: prev?.masteryPercent ?? defaultMastery,
      minutes: prev?.minutes ?? '45',
      requires: [...node.requires],
      rate: prev?.rate ?? '0.02',
      available: prev?.available ?? true,
      deadline: prev?.deadline ?? String(Math.max(15, defaultDeadline)),
    };
  });
}

export interface OptimizerValidationErrors {
  form?: string;
  topics: Record<string, string[]>;
}

export function buildOptimizePayload(params: {
  student: string;
  algorithm: OptimizerAlgorithm;
  availableMinutesRaw: string;
  breakMinutesRaw: string;
  revisionMinutesRaw: string;
  penaltyRaw: string;
  topics: EditableOptimizerTopic[];
}): { payload: OptimizeRequest | null; errors: OptimizerValidationErrors } {
  const errors: OptimizerValidationErrors = { topics: {} };

  const student = params.student.trim();
  if (!student) {
    errors.form = 'Enter a student identifier before optimizing.';
    return { payload: null, errors };
  }

  const available = Number(params.availableMinutesRaw);
  if (!Number.isInteger(available) || available < 0 || available > 1440) {
    errors.form = 'Available minutes must be a whole number from 0 to 1440.';
    return { payload: null, errors };
  }

  const breakMins = Number(params.breakMinutesRaw);
  if (!Number.isInteger(breakMins) || breakMins < 0 || breakMins > 120) {
    errors.form = 'Break minutes must be a whole number from 0 to 120.';
    return { payload: null, errors };
  }

  const revisionMins = Number(params.revisionMinutesRaw);
  if (!Number.isInteger(revisionMins) || revisionMins < 0 || revisionMins > 1440) {
    errors.form = 'Revision reserve must be a whole number from 0 to 1440.';
    return { payload: null, errors };
  }

  const penalty = Number(params.penaltyRaw);
  if (!Number.isFinite(penalty) || penalty < 0 || penalty > 100) {
    errors.form = 'Disruption penalty must be between 0 and 100.';
    return { payload: null, errors };
  }

  if (params.topics.length === 0) {
    errors.form = 'Add at least one topic in the Knowledge Graph before running the optimizer.';
    return { payload: null, errors };
  }

  const converted: OptimizerTopicInput[] = [];
  for (const row of params.topics) {
    const rowErrors: string[] = [];
    const name = row.name.trim();
    const weight = Number(row.weight);
    const masteryPct = Number(row.masteryPercent);
    const minutes = Number(row.minutes);
    const rate = Number(row.rate);
    const deadline = Number(row.deadline);

    if (!name) rowErrors.push('Topic name is required.');
    if (!Number.isFinite(weight) || weight <= 0 || weight > 100) {
      rowErrors.push('Weight must be > 0 and <= 100.');
    }
    if (!Number.isFinite(masteryPct) || masteryPct < 0 || masteryPct > 100) {
      rowErrors.push('Mastery must be 0–100%.');
    }
    if (!Number.isInteger(minutes) || minutes < BLOCK_MINUTES || minutes > 1440 || minutes % BLOCK_MINUTES !== 0) {
      rowErrors.push('Duration must be a multiple of 15 (15–1440).');
    }
    if (!Number.isFinite(rate) || rate <= 0 || rate > 1) {
      rowErrors.push('Rate must be > 0 and <= 1.');
    }
    if (!Number.isInteger(deadline) || deadline < 0 || deadline > 1440) {
      rowErrors.push('Deadline must be a whole number from 0 to 1440.');
    }

    if (rowErrors.length > 0) errors.topics[row.id] = rowErrors;

    converted.push({
      name,
      weight,
      mastery: percentToFraction(masteryPct),
      minutes,
      requires: row.requires,
      rate,
      available: row.available,
      deadline,
    });
  }

  if (Object.keys(errors.topics).length > 0) {
    return { payload: null, errors };
  }

  return {
    payload: {
      student,
      algorithm: params.algorithm,
      available_minutes: available,
      break_minutes: breakMins,
      revision_minutes: revisionMins,
      penalty,
      topics: converted,
    },
    errors,
  };
}

/**
 * Reference figures copied verbatim from backend experiments/simulation.txt.
 * Synthetic offline DAG benchmark — NOT live student results.
 */
export const REPO_SIMULATION_REFERENCE = {
  seed: 2026,
  cases: 30,
  budgetMinutes: 180,
  lostMinutes: 15,
  rows: [
    { method: 'baseline', utility: 10.4053, violations: 0, meanMs: 0.3767, utilizationPct: 100.0, recoveryUtility: 9.8774, recoveryMs: 0.2864 },
    { method: 'equal', utility: 8.9344, violations: 0, meanMs: 1.8219, utilizationPct: 100.0, recoveryUtility: 8.2369, recoveryMs: 1.5788 },
    { method: 'priority', utility: 9.9965, violations: 0, meanMs: 1.167, utilizationPct: 100.0, recoveryUtility: 9.4704, recoveryMs: 1.0609 },
    { method: 'marginal', utility: 10.4053, violations: 0, meanMs: 1.2048, utilizationPct: 100.0, recoveryUtility: 9.8774, recoveryMs: 1.0915 },
    { method: 'dp', utility: 10.675, violations: 0, meanMs: 1.5426, utilizationPct: 100.0, recoveryUtility: 10.1169, recoveryMs: 1.3496 },
  ],
} as const;
