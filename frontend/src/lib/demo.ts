import { EditableTopic, TopicRequest } from '../types/api';
import { percentToFraction } from './format';

export const DEFAULT_AVAILABLE_MINUTES = 185;

/**
 * Labelled Classical Mechanics demo with realistic prerequisite chains.
 * All weights, mastery estimates, and durations are editable sample values — NOT real student grades.
 */
export function createClassicalMechanicsDemo(): EditableTopic[] {
  return [
    {
      id: 'cm-vectors',
      name: 'Vectors & Calculus',
      weight: '10',
      masteryPercent: '85',
      minutes: '30',
      requires: [],
    },
    {
      id: 'cm-newton',
      name: 'Newtonian Mechanics',
      weight: '20',
      masteryPercent: '40',
      minutes: '45',
      requires: ['Vectors & Calculus'],
    },
    {
      id: 'cm-work',
      name: 'Work, Energy & Momentum',
      weight: '18',
      masteryPercent: '55',
      minutes: '45',
      requires: ['Newtonian Mechanics'],
    },
    {
      id: 'cm-lagrange',
      name: 'Lagrangian Mechanics',
      weight: '25',
      masteryPercent: '20',
      minutes: '60',
      requires: ['Newtonian Mechanics'],
    },
    {
      id: 'cm-rigid',
      name: 'Rigid Body Dynamics',
      weight: '15',
      masteryPercent: '30',
      minutes: '60',
      requires: ['Work, Energy & Momentum'],
    },
    {
      id: 'cm-hamilton',
      name: 'Hamiltonian & Poisson Brackets',
      weight: '22',
      masteryPercent: '15',
      minutes: '60',
      requires: ['Lagrangian Mechanics'],
    },
  ];
}

export function createTopicId(): string {
  return `topic-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export interface LocalFieldErrors {
  availableMinutes?: string;
  general?: string;
  topics: Record<string, string[]>;
}

/**
 * Validates and converts editable UI topics into the exact POST /api/plan payload.
 * Intentionally allows cyclic prerequisites to be submitted to the backend so the API
 * remains the source of truth for graph validation (matching test & spec requirements).
 */
export function buildPlanPayload(
  availableMinutesRaw: string,
  editableTopics: EditableTopic[],
): { payload: { available_minutes: number; topics: TopicRequest[] } | null; errors: LocalFieldErrors } {
  const errors: LocalFieldErrors = { topics: {} };

  const availableTrimmed = availableMinutesRaw.trim();
  const parsedAvailable = Number(availableTrimmed);
  if (
    availableTrimmed === '' ||
    !Number.isFinite(parsedAvailable) ||
    !Number.isInteger(parsedAvailable) ||
    parsedAvailable < 0 ||
    parsedAvailable > 1440
  ) {
    errors.availableMinutes = 'Enter a whole number of minutes from 0 to 1440.';
  }

  if (editableTopics.length === 0) {
    errors.general = 'Add at least one topic before requesting a study plan.';
  } else if (editableTopics.length > 40) {
    errors.general = 'The planner accepts at most 40 topics per request.';
  }

  const seenNames = new Map<string, string>();
  const convertedTopics: TopicRequest[] = [];

  for (const topic of editableTopics) {
    const topicErrors: string[] = [];
    const name = topic.name.trim();
    if (!name) {
      topicErrors.push('Topic name is required.');
    } else if (name.length > 100) {
      topicErrors.push('Topic name must be 100 characters or fewer.');
    } else if (seenNames.has(name)) {
      topicErrors.push(`Duplicate topic name "${name}". Each topic name must be unique.`);
    } else {
      seenNames.set(name, topic.id);
    }

    const weight = Number(topic.weight.trim());
    if (topic.weight.trim() === '' || !Number.isFinite(weight) || weight <= 0 || weight > 100) {
      topicErrors.push('Weight must be greater than 0 and at most 100.');
    }

    const masteryPercent = Number(topic.masteryPercent.trim());
    if (
      topic.masteryPercent.trim() === '' ||
      !Number.isFinite(masteryPercent) ||
      masteryPercent < 0 ||
      masteryPercent > 100
    ) {
      topicErrors.push('Mastery must be between 0% and 100%.');
    }

    const minutes = Number(topic.minutes.trim());
    if (
      topic.minutes.trim() === '' ||
      !Number.isFinite(minutes) ||
      !Number.isInteger(minutes) ||
      minutes < 15 ||
      minutes > 1440
    ) {
      topicErrors.push('Duration must be a whole number from 15 to 1440 minutes.');
    }

    if (topicErrors.length > 0) {
      errors.topics[topic.id] = topicErrors;
    }

    convertedTopics.push({
      name,
      weight,
      mastery: percentToFraction(masteryPercent),
      minutes,
      requires: topic.requires.map((r) => r.trim()).filter(Boolean),
    });
  }

  const hasTopicErrors = Object.keys(errors.topics).length > 0;
  if (errors.availableMinutes || errors.general || hasTopicErrors) {
    return { payload: null, errors };
  }

  return {
    payload: {
      available_minutes: parsedAvailable,
      topics: convertedTopics,
    },
    errors,
  };
}
