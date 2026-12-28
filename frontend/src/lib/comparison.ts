import { PlanResponse, PlanSnapshot } from '../types/api';

export interface TopicAllocationDiff {
  topic: string;
  oldMinutes: number;
  newMinutes: number;
  deltaMinutes: number;
  wasDeferred: boolean;
  isDeferred: boolean;
}

export interface PlanComparisonSummary {
  oldAvailableMinutes: number;
  newAvailableMinutes: number;
  availableDelta: number;
  oldScheduledMinutes: number;
  newScheduledMinutes: number;
  scheduledDelta: number;
  oldUnusedMinutes: number;
  newUnusedMinutes: number;
  unusedDelta: number;
  oldNextTopic: string | null;
  newNextTopic: string | null;
  newlyDeferred: string[];
  newlyCleared: string[];
  topicDiffs: TopicAllocationDiff[];
}

export function sumMinutesByTopic(plan: PlanResponse): Map<string, number> {
  const totals = new Map<string, number>();
  for (const session of plan.sessions) {
    totals.set(session.topic, (totals.get(session.topic) ?? 0) + session.minutes);
  }
  return totals;
}

export function comparePlanSnapshots(previous: PlanSnapshot, current: PlanSnapshot): PlanComparisonSummary {
  const oldTotals = sumMinutesByTopic(previous.plan);
  const newTotals = sumMinutesByTopic(current.plan);

  const oldDeferredSet = new Set(previous.plan.deferred);
  const newDeferredSet = new Set(current.plan.deferred);

  const allTopics = Array.from(
    new Set([
      ...previous.requestTopics.map((t) => t.name),
      ...current.requestTopics.map((t) => t.name),
      ...oldTotals.keys(),
      ...newTotals.keys(),
    ]),
  );

  const topicDiffs: TopicAllocationDiff[] = allTopics.map((topic) => {
    const oldMinutes = oldTotals.get(topic) ?? 0;
    const newMinutes = newTotals.get(topic) ?? 0;
    return {
      topic,
      oldMinutes,
      newMinutes,
      deltaMinutes: newMinutes - oldMinutes,
      wasDeferred: oldDeferredSet.has(topic),
      isDeferred: newDeferredSet.has(topic),
    };
  });

  const oldScheduledMinutes = previous.plan.sessions.reduce((sum, s) => sum + s.minutes, 0);
  const newScheduledMinutes = current.plan.sessions.reduce((sum, s) => sum + s.minutes, 0);

  const newlyDeferred = current.plan.deferred.filter((name) => !oldDeferredSet.has(name));
  const newlyCleared = previous.plan.deferred.filter(
    (name) => !newDeferredSet.has(name) && current.requestTopics.some((t) => t.name === name),
  );

  return {
    oldAvailableMinutes: previous.availableMinutes,
    newAvailableMinutes: current.availableMinutes,
    availableDelta: current.availableMinutes - previous.availableMinutes,
    oldScheduledMinutes,
    newScheduledMinutes,
    scheduledDelta: newScheduledMinutes - oldScheduledMinutes,
    oldUnusedMinutes: previous.plan.unused_minutes,
    newUnusedMinutes: current.plan.unused_minutes,
    unusedDelta: current.plan.unused_minutes - previous.plan.unused_minutes,
    oldNextTopic: previous.plan.sessions[0]?.topic ?? null,
    newNextTopic: current.plan.sessions[0]?.topic ?? null,
    newlyDeferred,
    newlyCleared,
    topicDiffs,
  };
}
