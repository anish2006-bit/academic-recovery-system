import { EditableTopic } from '../types/api';

export interface GraphAnalysis {
  layers: string[][];
  edges: Array<{ from: string; to: string; isCycleEdge: boolean; isUnknown: boolean }>;
  unknownRefs: Array<{ topic: string; missing: string }>;
  cycleTopics: string[];
  hasCycle: boolean;
}

/**
 * Pure UI analysis for drawing the prerequisite map and highlighting issues visually.
 * Backend validation in POST /api/plan remains the authoritative check.
 */
export function analyzePrerequisiteGraph(topics: EditableTopic[]): GraphAnalysis {
  const validNames = new Set(topics.map((t) => t.name.trim()).filter(Boolean));
  const depsMap = new Map<string, string[]>();
  const unknownRefs: Array<{ topic: string; missing: string }> = [];
  const rawEdges: Array<{ from: string; to: string; isUnknown: boolean }> = [];

  for (const t of topics) {
    const name = t.name.trim();
    if (!name) continue;
    const reqs = t.requires.map((r) => r.trim()).filter(Boolean);
    const validReqs: string[] = [];
    for (const req of reqs) {
      if (!validNames.has(req)) {
        unknownRefs.push({ topic: name, missing: req });
        rawEdges.push({ from: req, to: name, isUnknown: true });
      } else {
        validReqs.push(req);
        rawEdges.push({ from: req, to: name, isUnknown: false });
      }
    }
    depsMap.set(name, Array.from(new Set(validReqs)));
  }

  // Kahn-style topological layering
  const done = new Set<string>();
  const remaining = new Set(validNames);
  const layers: string[][] = [];

  while (remaining.size > 0) {
    const ready: string[] = [];
    for (const name of remaining) {
      const deps = depsMap.get(name) ?? [];
      if (deps.every((d) => done.has(d))) {
        ready.push(name);
      }
    }
    if (ready.length === 0) {
      // Remaining nodes participate in or depend on a cycle
      break;
    }
    ready.sort((a, b) => a.localeCompare(b));
    layers.push(ready);
    for (const name of ready) {
      done.add(name);
      remaining.delete(name);
    }
  }

  const cycleTopics = Array.from(remaining).sort((a, b) => a.localeCompare(b));
  const cycleSet = new Set(cycleTopics);

  if (cycleTopics.length > 0) {
    layers.push(cycleTopics);
  }

  const edges = rawEdges.map((edge) => ({
    ...edge,
    isCycleEdge: !edge.isUnknown && cycleSet.has(edge.from) && cycleSet.has(edge.to),
  }));

  return {
    layers,
    edges,
    unknownRefs,
    cycleTopics,
    hasCycle: cycleTopics.length > 0,
  };
}
