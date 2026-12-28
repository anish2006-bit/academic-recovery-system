/**
 * TypeScript contract mirrored from backend/openapi.generated.json.
 * Original stateless /api/health, /api/plan, and /api/pages types are preserved.
 */

export interface TopicRequest {
  name: string;
  weight: number;
  mastery: number;
  minutes: number;
  requires: string[];
}

export interface PlanRequest {
  available_minutes: number;
  topics: TopicRequest[];
}

export interface PlanSession {
  topic: string;
  start_minute: number;
  minutes: number;
  reason: string;
}

export interface PlanResponse {
  sessions: PlanSession[];
  unused_minutes: number;
  deferred: string[];
}

export interface PdfPage {
  page: number;
  text: string;
}

export interface HealthResponse {
  status: string;
}

export interface FastApiValidationErrorItem {
  loc: (string | number)[];
  msg: string;
  type: string;
  input?: unknown;
  ctx?: Record<string, unknown>;
}

export interface HttpValidationError {
  detail: FastApiValidationErrorItem[] | string | Record<string, unknown>;
}

export interface CourseInput {
  name: string;
}

export interface CourseView {
  id: number;
  name: string;
}

export type DocumentKind = 'notes' | 'assignment' | 'exam' | 'syllabus';

export interface DocumentView {
  id: number;
  source: string;
  kind: DocumentKind;
  year: number | null;
  pages: number;
  empty_pages: number[];
  chunks: number;
}

export interface SearchHit {
  document_id: number;
  source: string;
  page: number;
  start: number;
  text: string;
  score: number;
}

export interface GraphNode {
  name: string;
  requires: string[];
}

export interface GraphResponse {
  nodes: GraphNode[];
  edges: [string, string][];
  order: string[];
  missing: string[];
  closure: Record<string, string[]>;
  path: string[];
}

export interface PyqQuestion {
  document_id: number;
  page: number;
  year: number | null;
  number: string;
  text: string;
  marks: number | null;
  topic: string | null;
  similarity: number;
  group: number;
}

export interface PyqHistoryResponse {
  questions: PyqQuestion[];
  frequency: Record<string, number>;
  known_marks: Record<string, number>;
  weighted_counts: Record<string, number>;
  papers: number;
  missing_marks: number;
  missing_year: number;
  unmatched: number;
  warning: string;
}

export interface MasteryParameters {
  initial?: number;
  learn?: number;
  guess?: number;
  slip?: number;
  alpha?: number;
  beta?: number;
}

export interface AssessmentInput {
  student: string;
  topic: string;
  correct: boolean;
  diagnostic?: boolean;
  parameters?: MasteryParameters | null;
}

export interface MasteryEstimate {
  topic_id: number;
  correct: number;
  incorrect: number;
  beta_mean: number;
  beta_sd: number;
  bkt: number;
  weak: boolean;
}

export interface MasteryObservation {
  correct: boolean;
  diagnostic: boolean;
  snapshot: MasteryEstimate;
}

export interface MasteryProfile {
  topics: Record<string, MasteryEstimate>;
  history: MasteryObservation[];
}

export type OptimizerAlgorithm = 'equal' | 'priority' | 'marginal' | 'dp';

export interface OptimizerTopicInput {
  name: string;
  weight: number;
  mastery: number;
  minutes: number;
  requires: string[];
  rate: number;
  available: boolean;
  deadline: number;
}

export interface OptimizeRequest {
  student: string;
  algorithm: OptimizerAlgorithm;
  available_minutes: number;
  break_minutes: number;
  revision_minutes: number;
  penalty: number;
  topics: OptimizerTopicInput[];
}

export interface ScheduleSlot {
  topic: string;
  start: number;
  minutes: number;
}

export interface ScheduleAllocation {
  sessions: ScheduleSlot[];
  utility: number;
  deferred: Record<string, string>;
  unused: number;
  disruption: number;
}

export interface PlanEntry {
  id: number;
  topic: string;
  start: number;
  minutes: number;
  status: string;
}

export interface RecoveryReport {
  session_id: number;
  status: 'completed' | 'missed';
  elapsed?: number | null;
}

export interface PlanChangeResponse {
  plan_id: number;
  elapsed: number;
  remaining: number;
  before: PlanEntry[];
  after: PlanEntry[];
  completed: PlanEntry[];
  event: RecoveryReport | null;
  allocation: ScheduleAllocation;
}

/** Editable UI topic for the stateless baseline /api/plan workspace. */
export interface EditableTopic {
  id: string;
  name: string;
  weight: string;
  masteryPercent: string;
  minutes: string;
  requires: string[];
}

/** Editable UI topic for the persistent /api/courses/{c}/optimize workspace. */
export interface EditableOptimizerTopic {
  id: string;
  name: string;
  weight: string;
  masteryPercent: string;
  minutes: string;
  requires: string[];
  rate: string;
  available: boolean;
  deadline: string;
}

export interface PlanSnapshot {
  id: string;
  label: string;
  createdAt: string;
  availableMinutes: number;
  missedMinutes?: number;
  requestTopics: TopicRequest[];
  plan: PlanResponse;
}

export interface AlgorithmComparisonRow {
  algorithm: OptimizerAlgorithm;
  planId: number;
  utility: number;
  unused: number;
  scheduledMinutes: number;
  utilizationPct: number;
  deferredCount: number;
  deferred: Record<string, string>;
  disruption: number;
  sessionCount: number;
  clientRoundTripMs: number;
  change: PlanChangeResponse;
}

export type ActiveTab =
  | 'dashboard'
  | 'documents'
  | 'graph'
  | 'pyq'
  | 'mastery'
  | 'planner'
  | 'compare'
  | 'guide';

export type ApiHealthStatus = 'checking' | 'online' | 'offline';
