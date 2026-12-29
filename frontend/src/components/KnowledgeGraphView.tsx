import {
  AlertTriangle,
  CheckCircle2,
  GitBranch,
  LayoutGrid,
  Loader2,
  Maximize2,
  Plus,
  Route,
  Sparkles,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import {
  ApiError,
  deleteCourseTopic,
  fetchCourseGraph,
  patchCourseTopic,
  reanalyseCourse,
  upsertCourseGraph,
} from '../lib/api';
import {
  CourseView,
  DocumentView,
  GraphNode,
  GraphResponse,
  MasteryProfile,
  PrerequisiteSuggestion,
} from '../types/api';
import { ErrorAlert } from './ErrorAlert';

interface KnowledgeGraphViewProps {
  course: CourseView | null;
  studentId: string;
  graph: GraphResponse | null;
  mastery: MasteryProfile | null;
  documents?: DocumentView[];
  onGraphUpdated: (next: GraphResponse) => void;
  onRefreshGraphAndMastery: () => Promise<void>;
}

const NODE_W = 168;
const NODE_H = 56;
const COL_GAP = 64;
const ROW_GAP = 24;
const GRID_GAP_X = 24;
const GRID_GAP_Y = 20;
const PAD = 36;

interface PositionedNode {
  name: string;
  x: number;
  y: number;
  layer: number;
  isolated: boolean;
}

function layoutGraph(graph: GraphResponse): {
  nodes: PositionedNode[];
  byName: Map<string, PositionedNode>;
  width: number;
  height: number;
  connectedCount: number;
  isolatedCount: number;
} {
  const reqMap = new Map<string, string[]>();
  const connectedNames = new Set<string>();
  for (const n of graph.nodes) reqMap.set(n.name, n.requires);
  for (const [from, to] of graph.edges) {
    connectedNames.add(from);
    connectedNames.add(to);
  }
  for (const m of graph.missing) connectedNames.add(m);

  const ordered = graph.order.length > 0 ? graph.order : graph.nodes.map((n) => n.name);
  const allNames = [...ordered];
  for (const missing of graph.missing) {
    if (!allNames.includes(missing)) allNames.push(missing);
  }

  const connectedOrdered = allNames.filter((name) => connectedNames.has(name));
  const isolatedOrdered = allNames.filter((name) => !connectedNames.has(name));

  const depth = new Map<string, number>();
  for (const name of connectedOrdered) {
    const reqs = reqMap.get(name) ?? [];
    let maxParent = -1;
    for (const r of reqs) {
      const d = depth.get(r);
      if (d !== undefined && d > maxParent) maxParent = d;
    }
    depth.set(name, maxParent + 1);
  }

  const layers = new Map<number, string[]>();
  for (const name of connectedOrdered) {
    const d = depth.get(name) ?? 0;
    const list = layers.get(d) ?? [];
    list.push(name);
    layers.set(d, list);
  }

  const sortedLayers = Array.from(layers.keys()).sort((a, b) => a - b);
  const maxLayerSize = Math.max(0, ...sortedLayers.map((l) => (layers.get(l) ?? []).length));
  const connectedWidth =
    sortedLayers.length > 0
      ? sortedLayers.length * NODE_W + (sortedLayers.length - 1) * COL_GAP
      : 0;
  const connectedHeight =
    maxLayerSize > 0 ? maxLayerSize * NODE_H + (maxLayerSize - 1) * ROW_GAP : 0;

  // Wrap isolated (unconnected) topics into a balanced multi-column grid instead of a tall column.
  const isolatedCols =
    isolatedOrdered.length <= 2 ? Math.max(1, isolatedOrdered.length) : isolatedOrdered.length <= 6 ? 3 : 4;
  const isolatedRows =
    isolatedOrdered.length > 0 ? Math.ceil(isolatedOrdered.length / isolatedCols) : 0;
  const isolatedWidth =
    isolatedCols > 0 ? isolatedCols * NODE_W + (isolatedCols - 1) * GRID_GAP_X : 0;
  const isolatedHeight =
    isolatedRows > 0 ? isolatedRows * NODE_H + (isolatedRows - 1) * GRID_GAP_Y : 0;

  const sectionGap = connectedHeight > 0 && isolatedHeight > 0 ? 44 : 0;
  const totalWidth = Math.max(560, PAD * 2 + Math.max(connectedWidth, isolatedWidth));
  const totalHeight = Math.max(260, PAD * 2 + connectedHeight + sectionGap + isolatedHeight);

  const nodes: PositionedNode[] = [];
  const byName = new Map<string, PositionedNode>();

  const connectedStartX = Math.max(PAD, (totalWidth - connectedWidth) / 2);
  for (let colIdx = 0; colIdx < sortedLayers.length; colIdx++) {
    const layer = sortedLayers[colIdx];
    const names = layers.get(layer) ?? [];
    const colHeight = names.length * NODE_H + Math.max(0, names.length - 1) * ROW_GAP;
    const startY = PAD + (connectedHeight - colHeight) / 2;
    const x = connectedStartX + colIdx * (NODE_W + COL_GAP);
    names.forEach((name, idx) => {
      const pos: PositionedNode = {
        name,
        x,
        y: startY + idx * (NODE_H + ROW_GAP),
        layer,
        isolated: false,
      };
      nodes.push(pos);
      byName.set(name, pos);
    });
  }

  const gridStartX = Math.max(PAD, (totalWidth - isolatedWidth) / 2);
  const gridStartY = PAD + connectedHeight + sectionGap;
  isolatedOrdered.forEach((name, idx) => {
    const col = idx % isolatedCols;
    const row = Math.floor(idx / isolatedCols);
    const pos: PositionedNode = {
      name,
      x: gridStartX + col * (NODE_W + GRID_GAP_X),
      y: gridStartY + row * (NODE_H + GRID_GAP_Y),
      layer: 0,
      isolated: true,
    };
    nodes.push(pos);
    byName.set(name, pos);
  });

  return {
    nodes,
    byName,
    width: totalWidth,
    height: totalHeight,
    connectedCount: connectedOrdered.length,
    isolatedCount: isolatedOrdered.length,
  };
}

export function KnowledgeGraphView({
  course,
  studentId,
  graph,
  mastery,
  documents = [],
  onGraphUpdated,
  onRefreshGraphAndMastery,
}: KnowledgeGraphViewProps) {
  const docNameById = useMemo(
    () => new Map(documents.map((d) => [d.id, d.source])),
    [documents],
  );
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [pathTargets, setPathTargets] = useState<string[]>([]);
  const [activePath, setActivePath] = useState<string[]>([]);
  const [isLoadingPath, setIsLoadingPath] = useState(false);
  const [graphError, setGraphError] = useState<ApiError | string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [viewMode, setViewMode] = useState<'canvas' | 'grid'>('canvas');

  // Evidence-backed prerequisite suggestions (never invented client-side)
  const [suggestions, setSuggestions] = useState<PrerequisiteSuggestion[] | null>(null);
  const [selectedSuggestions, setSelectedSuggestions] = useState<string[]>([]);
  const [isCheckingSuggestions, setIsCheckingSuggestions] = useState(false);
  const [suggestionNotice, setSuggestionNotice] = useState<string | null>(null);

  // Add new topic (upsert) vs edit existing topic (PATCH with rename + rationales)
  const [editingOriginalName, setEditingOriginalName] = useState<string | null>(null);
  const [topicName, setTopicName] = useState('');
  const [topicReqs, setTopicReqs] = useState<string[]>([]);
  const [topicReasons, setTopicReasons] = useState<Record<string, string>>({});
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; startX: number; startY: number } | null>(null);

  const layout = useMemo(() => (graph ? layoutGraph(graph) : null), [graph]);
  const missingSet = new Set(graph?.missing ?? []);
  const pathSet = new Set(activePath);
  const pathEdges = useMemo(() => {
    const set = new Set<string>();
    if (!graph || activePath.length === 0) return set;
    for (const [from, to] of graph.edges) {
      if (pathSet.has(from) && pathSet.has(to)) set.add(`${from}->${to}`);
    }
    return set;
  }, [graph, activePath, pathSet]);

  const selectedNode = graph?.nodes.find((n) => n.name === selectedName) ?? null;
  const selectedReasons = (selectedNode && graph?.reasons?.[selectedNode.name]) || {};
  const dependentsOfSelected = useMemo(() => {
    if (!graph || !selectedName) return [];
    return graph.edges.filter(([from]) => from === selectedName).map(([, to]) => to);
  }, [graph, selectedName]);

  const handleLoadPath = async (targets: string[]) => {
    if (!course) return;
    setGraphError(null);
    setPathTargets(targets);
    if (targets.length === 0) {
      setActivePath([]);
      setIsLoadingPath(false);
      return;
    }
    setIsLoadingPath(true);
    try {
      const result = await fetchCourseGraph(course.id, {
        student: studentId.trim() || undefined,
        targets,
      });
      setActivePath(result.path);
    } catch (err) {
      setGraphError(err instanceof ApiError ? err : 'Could not compute learning path.');
    } finally {
      setIsLoadingPath(false);
    }
  };

  const resetForm = () => {
    setEditingOriginalName(null);
    setTopicName('');
    setTopicReqs([]);
    setTopicReasons({});
  };

  const handleSaveTopic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!course) return;
    const trimmed = topicName.trim();
    if (!trimmed) {
      setGraphError('Enter a topic name.');
      return;
    }
    setIsSaving(true);
    setGraphError(null);
    try {
      const cleanReasons: Record<string, string> = {};
      for (const req of topicReqs) {
        const note = topicReasons[req]?.trim();
        if (note) cleanReasons[req] = note;
      }

      if (editingOriginalName) {
        const next = await patchCourseTopic(course.id, editingOriginalName, {
          name: trimmed,
          requires: topicReqs,
          reasons: cleanReasons,
        });
        onGraphUpdated(next);
        setSelectedName(trimmed);
        await onRefreshGraphAndMastery();
      } else {
        const updatedNode: GraphNode = { name: trimmed, requires: topicReqs };
        const existingOthers = (graph?.nodes ?? []).filter((n) => n.name !== trimmed);
        let next = await upsertCourseGraph(course.id, [...existingOthers, updatedNode]);
        if (Object.keys(cleanReasons).length > 0) {
          next = await patchCourseTopic(course.id, trimmed, { reasons: cleanReasons });
        }
        onGraphUpdated(next);
        setSelectedName(trimmed);
      }
      resetForm();
    } catch (err) {
      setGraphError(err instanceof ApiError ? err : 'Failed to save topic.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (!course || !selectedNode) return;
    setGraphError(null);
    try {
      await deleteCourseTopic(course.id, selectedNode.name);
      setConfirmDelete(false);
      setSelectedName(null);
      if (editingOriginalName === selectedNode.name) resetForm();
      await onRefreshGraphAndMastery();
    } catch (err) {
      setConfirmDelete(false);
      setGraphError(err instanceof ApiError ? err : 'Could not delete topic.');
    }
  };

  const handleEditSelected = (node: GraphNode) => {
    setEditingOriginalName(node.name);
    setTopicName(node.name);
    setTopicReqs([...node.requires]);
    setTopicReasons({ ...(graph?.reasons?.[node.name] ?? {}) });
    setConfirmDelete(false);
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if ((e.target as Element).closest('[data-graph-node="true"]')) return;
    dragRef.current = { x: e.clientX, y: e.clientY, startX: pan.x, startY: pan.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.startX + (e.clientX - dragRef.current.x),
      y: dragRef.current.startY + (e.clientY - dragRef.current.y),
    });
  };
  const handlePointerUp = () => {
    dragRef.current = null;
  };

  const nodeStyle = (name: string) => {
    if (missingSet.has(name)) {
      return { fill: '#fef3c7', stroke: '#b45309', text: '#92400e', tag: 'Missing' };
    }
    const est = mastery?.topics[name];
    if (est && est.bkt >= 0.8) {
      return { fill: '#e6f7f0', stroke: '#047857', text: '#065f46', tag: `${Math.round(est.bkt * 100)}%` };
    }
    if (est) {
      return {
        fill: est.weak ? '#fef3c7' : '#e6f4f3',
        stroke: est.weak ? '#b45309' : '#0d7c7b',
        text: '#0f2038',
        tag: `${Math.round(est.bkt * 100)}%`,
      };
    }
    return { fill: '#faf8f4', stroke: '#94a3b8', text: '#0f2038', tag: 'Unassessed' };
  };

  const suggestionKey = (parent: string, child: string) => `${parent}=>${child}`;

  const handleLoadSuggestions = async () => {
    if (!course) return;
    setIsCheckingSuggestions(true);
    setGraphError(null);
    setSuggestionNotice(null);
    try {
      const report = await reanalyseCourse(course.id, {
        student: studentId.trim() || 'student-1',
        limit: Math.min(40, Math.max(16, (graph?.nodes.length ?? 0) || 16)),
        save_topics: false,
        accept: [],
      });
      setSuggestions(report.suggestions);
      setSelectedSuggestions([]);
    } catch (err) {
      setGraphError(err instanceof ApiError ? err : 'Could not check prerequisite evidence.');
    } finally {
      setIsCheckingSuggestions(false);
    }
  };

  const handleAcceptSuggestions = async () => {
    if (!course || !suggestions || selectedSuggestions.length === 0) return;
    setIsCheckingSuggestions(true);
    setGraphError(null);
    setSuggestionNotice(null);
    try {
      const chosen = new Set(selectedSuggestions);
      const acceptPairs: [string, string][] = suggestions
        .filter((s) => chosen.has(suggestionKey(s.parent, s.child)))
        .map((s) => [s.parent, s.child]);
      const report = await reanalyseCourse(course.id, {
        student: studentId.trim() || 'student-1',
        limit: Math.min(40, Math.max(16, (graph?.nodes.length ?? 0) || 16)),
        save_topics: true,
        accept: acceptPairs,
      });
      onGraphUpdated(report.graph);
      setSuggestions(report.suggestions.filter((s) => !chosen.has(suggestionKey(s.parent, s.child))));
      setSelectedSuggestions([]);
      setSuggestionNotice(`Added ${acceptPairs.length} evidence-backed prerequisite link(s).`);
      await onRefreshGraphAndMastery();
    } catch (err) {
      setGraphError(err instanceof ApiError ? err : 'Could not save accepted prerequisites.');
    } finally {
      setIsCheckingSuggestions(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-editorial text-2xl font-semibold text-navy">Knowledge Graph</h1>
        <p className="text-xs text-slate-meta">
          Explore topic dependencies, review evidence-backed prerequisite suggestions, and plan a
          focused learning path.
        </p>
      </div>

      {graphError && <ErrorAlert error={graphError} onDismiss={() => setGraphError(null)} />}

      {!course ? (
        <div className="rounded-2xl border border-dashed border-border-strong bg-surface p-10 text-center text-sm text-navy-muted">
          Create or select a course to inspect and edit its prerequisite graph.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          {/* Interactive SVG Canvas */}
          <div className="rounded-2xl border border-border-subtle bg-surface shadow-[var(--shadow-card)] lg:col-span-8 overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-subtle bg-canvas px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-meta">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-text" /> Mastered ≥80%
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-teal" /> Assessed
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-text" /> Weak / Missing
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full border border-slate-400 bg-canvas" /> Unassessed
                </span>
              </div>

              <div className="flex items-center gap-1">
                <div className="mr-1.5 inline-flex rounded-md border border-border-subtle bg-surface p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setViewMode('canvas')}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium ${
                      viewMode === 'canvas' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
                    }`}
                  >
                    <GitBranch className="h-3 w-3" /> Graph
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium ${
                      viewMode === 'grid' ? 'bg-navy text-canvas' : 'text-navy-muted hover:text-navy'
                    }`}
                  >
                    <LayoutGrid className="h-3 w-3" /> Grid
                  </button>
                </div>
                {viewMode === 'canvas' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
                      aria-label="Zoom out"
                      className="rounded-md border border-border-subtle bg-surface p-1 text-navy-muted hover:text-navy"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-11 text-center font-mono text-[11px] text-navy-muted tabular-nums">
                      {Math.round(zoom * 100)}%
                    </span>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                      aria-label="Zoom in"
                      className="rounded-md border border-border-subtle bg-surface p-1 text-navy-muted hover:text-navy"
                    >
                      <ZoomIn className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setZoom(1);
                        setPan({ x: 0, y: 0 });
                      }}
                      aria-label="Reset zoom and pan"
                      className="ml-1 rounded-md border border-border-subtle bg-surface p-1 text-navy-muted hover:text-navy"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>

            {!layout || layout.nodes.length === 0 ? (
              <div className="px-6 py-16 text-center text-sm text-slate-meta">
                No topics in this course graph yet. Add your first topic on the right.
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2 lg:grid-cols-3 bg-[#faf8f4]">
                {layout.nodes.map((node) => {
                  const style = nodeStyle(node.name);
                  const isSelected = selectedName === node.name;
                  const reqs = graph?.nodes.find((n) => n.name === node.name)?.requires ?? [];
                  return (
                    <button
                      key={node.name}
                      type="button"
                      onClick={() => {
                        setSelectedName(isSelected ? null : node.name);
                        setConfirmDelete(false);
                      }}
                      className={`rounded-xl border p-3 text-left transition-colors ${
                        isSelected
                          ? 'border-navy ring-1 ring-navy bg-surface'
                          : 'border-border-subtle bg-surface hover:border-teal'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-xs font-semibold text-navy leading-snug">
                          {node.name}
                        </span>
                        <span className="shrink-0 rounded-full bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-navy-muted">
                          {style.tag}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[11px] text-slate-meta">
                        {reqs.length > 0 ? `Requires: ${reqs.join(', ')}` : 'No prerequisites linked'}
                      </p>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="relative h-[440px] w-full bg-[#faf8f4] overflow-hidden cursor-grab active:cursor-grabbing">
                {layout.isolatedCount > 0 && layout.connectedCount > 0 && (
                  <span className="pointer-events-none absolute right-3 bottom-2 z-10 rounded-md bg-surface/90 border border-border-subtle px-2 py-0.5 text-[10px] text-slate-meta">
                    {layout.connectedCount} linked · {layout.isolatedCount} standalone topics
                  </span>
                )}
                {layout.isolatedCount > 0 && layout.connectedCount === 0 && (
                  <span className="pointer-events-none absolute left-3 top-2 z-10 rounded-md bg-amber-soft/90 border border-amber-border px-2 py-0.5 text-[10px] text-amber-text">
                    No prerequisite links saved yet — check suggestions below or link manually
                  </span>
                )}
                <svg
                  className="h-full w-full touch-none"
                  viewBox={`0 0 ${layout.width} ${layout.height}`}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  onWheel={(e) => {
                    e.preventDefault();
                    const delta = e.deltaY < 0 ? 0.1 : -0.1;
                    setZoom((z) => Math.min(2.2, Math.max(0.45, Number((z + delta).toFixed(2)))));
                  }}
                >
                  <defs>
                    <marker id="arrow-default" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
                    </marker>
                    <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                      <path d="M 0 0 L 10 5 L 0 10 z" fill="#0d7c7b" />
                    </marker>
                  </defs>

                  <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
                    {(graph?.edges ?? []).map(([from, to]) => {
                      const src = layout.byName.get(from);
                      const dst = layout.byName.get(to);
                      if (!src || !dst) return null;
                      const x1 = src.x + NODE_W;
                      const y1 = src.y + NODE_H / 2;
                      const x2 = dst.x;
                      const y2 = dst.y + NODE_H / 2;
                      const cx = (x1 + x2) / 2;
                      const reason = graph?.reasons?.[to]?.[from];
                      const highlighted =
                        pathEdges.has(`${from}->${to}`) ||
                        from === selectedName ||
                        to === selectedName;

                      return (
                        <path
                          key={`${from}->${to}`}
                          d={`M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`}
                          fill="none"
                          stroke={highlighted ? '#0d7c7b' : '#cbd5e1'}
                          strokeWidth={highlighted ? 2.5 : 1.5}
                          markerEnd={highlighted ? 'url(#arrow-active)' : 'url(#arrow-default)'}
                        >
                          {reason && <title>{`${from} → ${to}: ${reason}`}</title>}
                        </path>
                      );
                    })}

                    {layout.nodes.map((node) => {
                      const style = nodeStyle(node.name);
                      const isSelected = selectedName === node.name;
                      const isOnPath = pathSet.has(node.name);
                      return (
                        <g
                          key={node.name}
                          data-graph-node="true"
                          role="button"
                          tabIndex={0}
                          aria-label={`${node.name} (${style.tag})`}
                          className="cursor-pointer outline-none"
                          onClick={() => {
                            setSelectedName(isSelected ? null : node.name);
                            setConfirmDelete(false);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedName(isSelected ? null : node.name);
                            }
                          }}
                        >
                          <rect
                            x={node.x}
                            y={node.y}
                            width={NODE_W}
                            height={NODE_H}
                            rx={10}
                            fill={style.fill}
                            stroke={isSelected || isOnPath ? '#0f2038' : style.stroke}
                            strokeWidth={isSelected ? 2.5 : isOnPath ? 2 : 1.4}
                          />
                          <text x={node.x + 10} y={node.y + 23} fontSize={11.5} fontWeight={600} fill={style.text}>
                            {node.name.length > 20 ? `${node.name.slice(0, 19)}…` : node.name}
                          </text>
                          <text x={node.x + 10} y={node.y + 42} fontSize={10} fontFamily="JetBrains Mono, monospace" fill="#43556d">
                            {isOnPath ? `PATH · ${style.tag}` : style.tag}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                </svg>
              </div>
            )}

            {graph && graph.order.length > 0 && (
              <div className="border-t border-border-subtle bg-canvas px-4 py-3 space-y-2 text-xs">
                {graph.missing.length > 0 && (
                  <div className="flex items-center gap-1.5 text-amber-text font-medium">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Missing prerequisites: {graph.missing.join(', ')}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-navy-muted">Order:</span>
                  {graph.order.map((name, i) => (
                    <span key={name} className="inline-flex items-center gap-1 text-navy">
                      <button
                        type="button"
                        onClick={() => setSelectedName(name)}
                        className="rounded bg-surface border border-border-subtle px-1.5 py-0.5 hover:border-teal"
                      >
                        {name}
                      </button>
                      {i < graph.order.length - 1 && <span className="text-slate-meta">→</span>}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Inspector, learning path & edit form */}
          <div className="space-y-4 lg:col-span-4">
            <section className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-teal" />
                  <h2 className="font-editorial text-base font-semibold text-navy">
                    Evidence-Backed Suggestions
                  </h2>
                </div>
                <button
                  type="button"
                  disabled={isCheckingSuggestions}
                  onClick={() => void handleLoadSuggestions()}
                  className="inline-flex items-center gap-1 rounded-lg border border-border-strong bg-canvas px-2.5 py-1 text-[11px] font-semibold text-navy hover:border-teal disabled:opacity-60"
                >
                  {isCheckingSuggestions && <Loader2 className="h-3 w-3 animate-spin" />}
                  {suggestions === null ? 'Find Suggestions' : 'Refresh'}
                </button>
              </div>
              <p className="text-[11px] text-slate-meta">
                Only explicit prerequisite statements found in your readable course files are shown.
                No links are invented or added without your approval.
              </p>
              {suggestionNotice && (
                <p className="rounded-lg border border-emerald-border bg-emerald-soft px-2.5 py-1.5 text-[11px] font-medium text-emerald-text">
                  {suggestionNotice}
                </p>
              )}
              {suggestions !== null && suggestions.length === 0 && (
                <p className="rounded-lg border border-dashed border-border-strong bg-canvas px-3 py-2.5 text-[11px] text-slate-meta">
                  No explicit prerequisite statements were found in readable documents yet. Link
                  topics manually below or upload notes/syllabus pages containing prerequisite rules.
                </p>
              )}
              {suggestions && suggestions.length > 0 && (
                <div className="space-y-2">
                  <ul className="space-y-1.5 max-h-52 overflow-y-auto pr-1 thin-scroll text-[11px]">
                    {suggestions.map((s) => {
                      const key = suggestionKey(s.parent, s.child);
                      const checked = selectedSuggestions.includes(key);
                      const sourceLabel =
                        docNameById.get(s.source.document_id) ?? `Document #${s.source.document_id}`;
                      return (
                        <li
                          key={key}
                          className="rounded-lg border border-border-subtle bg-canvas p-2.5"
                        >
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) =>
                                setSelectedSuggestions((prev) =>
                                  e.target.checked
                                    ? [...prev, key]
                                    : prev.filter((item) => item !== key),
                                )
                              }
                              className="mt-0.5 accent-teal"
                            />
                            <span className="min-w-0 flex-1 space-y-0.5">
                              <span className="block font-semibold text-navy">
                                {s.parent} → {s.child}{' '}
                                <span className="rounded bg-teal-soft px-1.5 py-0.5 font-mono text-[10px] text-teal-dark">
                                  {Math.round(s.confidence * 100)}% confidence
                                </span>
                              </span>
                              <span className="block text-slate-meta">
                                {sourceLabel}, p.{s.source.page}: &ldquo;{s.explanation}&rdquo;
                              </span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                  <button
                    type="button"
                    disabled={isCheckingSuggestions || selectedSuggestions.length === 0}
                    onClick={() => void handleAcceptSuggestions()}
                    className="w-full rounded-lg bg-teal px-3 py-1.5 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-50"
                  >
                    Accept Selected ({selectedSuggestions.length})
                  </button>
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-[var(--shadow-card)] space-y-3">
              <div className="flex items-center gap-2">
                <Route className="h-4 w-4 text-teal" />
                <h2 className="font-editorial text-base font-semibold text-navy">
                  Personalized Learning Path
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(graph?.nodes ?? []).map((n) => {
                  const active = pathTargets.includes(n.name);
                  return (
                    <button
                      key={n.name}
                      type="button"
                      onClick={() => {
                        const next = active
                          ? pathTargets.filter((t) => t !== n.name)
                          : [...pathTargets, n.name];
                        void handleLoadPath(next);
                      }}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                        active
                          ? 'border-navy bg-navy text-canvas font-medium'
                          : 'border-border-subtle bg-canvas text-navy-muted hover:bg-subtle'
                      }`}
                    >
                      {n.name}
                    </button>
                  );
                })}
              </div>
              {pathTargets.length > 0 && (
                <div className="rounded-xl border border-teal-border bg-teal-soft/60 px-3 py-2 text-xs text-navy">
                  {isLoadingPath ? (
                    <span className="inline-flex items-center gap-1.5 text-slate-meta">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Computing learning path…
                    </span>
                  ) : activePath.length === 0 ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-text font-medium">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      All required topics are already mastered.
                    </span>
                  ) : (
                    <span>
                      <strong>Recommended path:</strong> {activePath.join(' → ')}
                    </span>
                  )}
                </div>
              )}
            </section>

            {selectedNode && (
              <section className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-[var(--shadow-card)] space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-navy">{selectedNode.name}</h3>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleEditSelected(selectedNode)}
                      className="rounded-md bg-subtle px-2 py-0.5 text-[11px] font-medium text-navy hover:bg-subtle-hover"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${selectedNode.name}`}
                      onClick={() => setConfirmDelete((v) => !v)}
                      className="rounded-md p-1 text-slate-meta hover:bg-crimson-soft hover:text-crimson-text"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {confirmDelete && (
                  <div className="rounded-lg border border-crimson-border bg-crimson-soft/60 p-2.5 space-y-1.5">
                    <p className="text-[11px] text-crimson-text font-medium">
                      Delete &ldquo;{selectedNode.name}&rdquo;? Topics required by other topics,
                      saved plans, or assessments must be unlinked first.
                    </p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => void handleDeleteSelected()}
                        className="rounded bg-crimson-text px-2 py-0.5 text-[11px] font-semibold text-canvas"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="rounded border border-border-strong bg-surface px-2 py-0.5 text-[11px]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <p className="text-navy-muted">
                  <strong>Direct prerequisites:</strong>{' '}
                  {selectedNode.requires.length > 0 ? selectedNode.requires.join(', ') : 'None'}
                </p>

                {selectedNode.requires.length > 0 && (
                  <ul className="space-y-1 rounded-lg bg-canvas p-2.5 text-[11px]">
                    {selectedNode.requires.map((req) => (
                      <li key={req} className="text-navy-muted">
                        <strong className="text-navy">{req}:</strong>{' '}
                        {selectedReasons[req] ? selectedReasons[req] : 'No rationale recorded.'}
                      </li>
                    ))}
                  </ul>
                )}

                <p className="text-navy-muted">
                  <strong>Full closure:</strong>{' '}
                  {(graph?.closure[selectedNode.name] ?? []).length > 0
                    ? graph?.closure[selectedNode.name].join(', ')
                    : 'None'}
                </p>
                <p className="text-navy-muted">
                  <strong>Unlocks:</strong>{' '}
                  {dependentsOfSelected.length > 0 ? dependentsOfSelected.join(', ') : 'Leaf topic'}
                </p>
              </section>
            )}

            {/* Add or PATCH Topic Form */}
            <form
              onSubmit={(e) => void handleSaveTopic(e)}
              className="rounded-2xl border border-border-subtle bg-surface p-4 shadow-[var(--shadow-card)] space-y-3"
            >
              <div className="flex items-center justify-between">
                <h2 className="font-editorial text-base font-semibold text-navy">
                  {editingOriginalName ? `Edit "${editingOriginalName}"` : 'Add Topic'}
                </h2>
                {editingOriginalName && (
                  <button
                    type="button"
                    onClick={resetForm}
                    className="text-[11px] font-medium text-navy-muted hover:text-navy"
                  >
                    Cancel edit
                  </button>
                )}
              </div>

              <div>
                <label htmlFor="graph-topic-name" className="block text-[11px] font-semibold text-navy-muted mb-1">
                  Topic name
                </label>
                <input
                  id="graph-topic-name"
                  type="text"
                  maxLength={100}
                  value={topicName}
                  onChange={(e) => setTopicName(e.target.value)}
                  placeholder="e.g. Lagrangian Mechanics"
                  className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-1.5 text-xs text-navy focus:border-teal focus:bg-surface"
                />
              </div>

              {(graph?.nodes ?? []).some(
                (n) => n.name !== (editingOriginalName ?? topicName.trim()),
              ) && (
                <div className="space-y-2">
                  <span className="block text-[11px] font-semibold text-navy-muted">
                    Prerequisites
                  </span>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto thin-scroll">
                    {(graph?.nodes ?? [])
                      .filter((n) => n.name !== (editingOriginalName ?? topicName.trim()))
                      .map((n) => {
                        const selected = topicReqs.includes(n.name);
                        return (
                          <button
                            key={n.name}
                            type="button"
                            onClick={() =>
                              setTopicReqs((prev) =>
                                prev.includes(n.name)
                                  ? prev.filter((r) => r !== n.name)
                                  : [...prev, n.name],
                              )
                            }
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                              selected
                                ? 'border-teal bg-teal text-canvas font-medium'
                                : 'border-border-subtle bg-canvas text-navy-muted hover:bg-subtle'
                            }`}
                          >
                            {n.name}
                          </button>
                        );
                      })}
                  </div>

                  {topicReqs.length > 0 && (
                    <div className="space-y-1.5 pt-1">
                      <span className="block text-[11px] font-semibold text-navy-muted">
                        Prerequisite rationales (optional)
                      </span>
                      {topicReqs.map((req) => (
                        <input
                          key={req}
                          type="text"
                          maxLength={500}
                          placeholder={`Why ${req} is required…`}
                          value={topicReasons[req] ?? ''}
                          onChange={(e) =>
                            setTopicReasons((prev) => ({ ...prev, [req]: e.target.value }))
                          }
                          className="w-full rounded-lg border border-border-subtle bg-canvas px-2.5 py-1 text-[11px] text-navy"
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={isSaving}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-teal px-3.5 py-2 text-xs font-semibold text-canvas hover:bg-teal-dark disabled:opacity-60"
              >
                <Plus className="h-3.5 w-3.5" />
                {isSaving
                  ? 'Saving…'
                  : editingOriginalName
                    ? 'Save Topic Changes'
                    : 'Save Topic to Graph'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
