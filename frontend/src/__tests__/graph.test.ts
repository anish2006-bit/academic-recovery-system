import { describe, expect, it } from 'vitest';
import { buildPlanPayload, createClassicalMechanicsDemo } from '../lib/demo';
import { analyzePrerequisiteGraph } from '../lib/graph';

describe('demo payload and prerequisite graph', () => {
  it('converts Classical Mechanics demo mastery percentages to fractions', () => {
    const demo = createClassicalMechanicsDemo();
    const { payload, errors } = buildPlanPayload('185', demo);

    expect(errors.availableMinutes).toBeUndefined();
    expect(Object.keys(errors.topics)).toHaveLength(0);
    expect(payload).not.toBeNull();
    expect(payload?.available_minutes).toBe(185);
    expect(payload?.topics[0].mastery).toBe(0.85);
    expect(payload?.topics[1].mastery).toBe(0.4);
  });

  it('allows cyclic prerequisites to pass client conversion so backend validates them', () => {
    const topics = [
      { id: 'a', name: 'Topic A', weight: '10', masteryPercent: '20', minutes: '30', requires: ['Topic B'] },
      { id: 'b', name: 'Topic B', weight: '20', masteryPercent: '10', minutes: '30', requires: ['Topic A'] },
    ];
    const { payload } = buildPlanPayload('60', topics);
    expect(payload).not.toBeNull();

    const graph = analyzePrerequisiteGraph(topics);
    expect(graph.hasCycle).toBe(true);
    expect(graph.cycleTopics).toEqual(['Topic A', 'Topic B']);
  });

  it('rejects duplicate topic names and out-of-range mastery locally', () => {
    const topics = [
      { id: '1', name: 'Optics', weight: '10', masteryPercent: '120', minutes: '30', requires: [] },
      { id: '2', name: 'Optics', weight: '0', masteryPercent: '50', minutes: '10', requires: [] },
    ];
    const { payload, errors } = buildPlanPayload('90', topics);
    expect(payload).toBeNull();
    expect(errors.topics['1'].length).toBeGreaterThan(0);
    expect(errors.topics['2'].length).toBeGreaterThan(0);
  });
});
