/**
 * TypeScript contract mirrored from the canonical root openapi.json (port 8002).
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
  ocr?: boolean;
  warning?: string | null;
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

// --- Authentication ---

export interface AuthCredentials {
  remember_me?: boolean;
  username: string;
  password: string;
}

export interface AuthIdentity {
  username: string;
}

export interface AuthAccess extends AuthIdentity {
  access_token: string;
  token_type: string;
  expires_at: number;
}

// --- Courses ---

export interface CourseInput {
  name: string;
  exam_at?: string | null;
  daily_minutes?: number | null;
}

export interface CoursePatch {
  name?: string | null;
  exam_at?: string | null;
  daily_minutes?: number | null;
}

export interface CourseView {
  id: number;
  name: string;
  exam_at?: string | null;
  daily_minutes?: number | null;
}

// --- Documents & Retrieval ---

export type DocumentKind = 'notes' | 'assignment' | 'exam' | 'syllabus';

export interface DocumentView {
  id: number;
  source: string;
  kind: DocumentKind;
  year: number | null;
  pages: number;
  empty_pages: number[];
  ocr_pages?: number[];
  warnings?: string[];
  chunks: number;
  duplicate?: boolean;
  transcript?: boolean;
}

export interface DocumentPatch {
  kind?: DocumentKind | null;
  year?: number | null;
}

export interface StoredChunk {
  start: number;
  text: string;
}

export interface StoredPage {
  page: number;
  text: string;
  chunks: StoredChunk[];
}

export interface SearchHit {
  document_id: number;
  source: string;
  page: number;
  start: number;
  text: string;
  score: number;
  transcript?: boolean;
  start_seconds?: number | null;
  end_seconds?: number | null;
  video_id?: string | null;
}

// --- Knowledge Graph ---

export interface GraphNode {
  name: string;
  requires: string[];
}

export interface TopicPatch {
  name?: string | null;
  requires?: string[] | null;
  reasons?: Record<string, string> | null;
}

export interface GraphResponse {
  nodes: GraphNode[];
  edges: [string, string][];
  order: string[];
  missing: string[];
  closure: Record<string, string[]>;
  path: string[];
  reasons?: Record<string, Record<string, string>>;
}

// --- PYQ Analytics ---

export type PyqPattern = 'standard' | 'parenthesized' | 'numbered';

export interface PyqMarkWarning {
  code: 'full_marks_mismatch' | 'marks_inferred';
  expected: number | null;
  parsed: number;
  difference: number;
}

export interface PyqCoverage {
  document_id: number;
  questions: number;
  unparsed_lines: number;
  full_marks?: number | null;
  parsed_marks?: number;
  observed_marks?: number;
  inferred_marks?: number;
  warnings?: PyqMarkWarning[];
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
  context?: string;
  end_page?: number | null;
}

export interface PyqHistoryResponse {
  coverage?: PyqCoverage[];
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

// --- Mastery & Diagnostics ---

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
  bkt_calibrated?: boolean;
  topics: Record<string, MasteryEstimate>;
  history: MasteryObservation[];
}

export interface NewDiagnosticQuestion {
  topic: string;
  text: string;
  choices: string[];
  correct_index: number;
  rubric?: string | null;
}

export interface StoredDiagnosticQuestion {
  id: number;
  topic: string;
  text: string;
  choices: string[];
}

export interface DiagnosticSubmission {
  student: string;
  choice: number;
}

export interface DiagnosticGrade {
  correct: boolean;
  rubric: string | null;
  mastery: MasteryEstimate;
}

// --- Optimizer, Saved Plans, Recovery & Comparison ---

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

export interface SavedPlan {
  plan_id: number;
  student: string;
  algorithm: string;
  status: string;
  latest: PlanChangeResponse;
}

export interface ComparisonMeasurement {
  allocation: ScheduleAllocation;
  runtime_ms: number;
  constraint_violations: number;
  utilization_pct: number;
}

export interface ComparisonResult extends ComparisonMeasurement {
  recovery?: ComparisonMeasurement | null;
}

// --- AI Assistance, Search, Tutor, Workflow & Solver ---

export type SearchMode = 'bm25' | 'dense' | 'hybrid';

export interface AiAvailability {
  provider: string;
  private_generation: boolean;
  dense: boolean;
  reranker: boolean;
  local_available: boolean | null;
}

export type AiSolveMethod = 'equal' | 'priority' | 'marginal' | 'exact' | 'cp';

export interface AiSolveRequest {
  available_minutes: number;
  topics: OptimizerTopicInput[];
  method: AiSolveMethod;
  revision?: number;
  continuous?: number;
  pause?: number;
  previous?: Record<string, number>;
  penalty?: number;
  seconds?: number;
}

export interface AiSolveResult {
  status: string;
  study?: ScheduleSlot[];
  revision_starts?: number[];
  utility?: number;
  disruption?: number;
  objective?: number;
  gap?: number | null;
  seconds_limit?: number | null;
}

export interface AiSearchQuery {
  text: string;
  mode?: SearchMode;
  k?: number;
  kind?: DocumentKind | null;
  year?: number | null;
  source?: string | null;
  rerank?: boolean;
}

export interface AiTurn {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiAskRequest extends AiSearchQuery {
  history?: AiTurn[];
  context_chars?: number;
}

export interface HttpValidationError {
  detail: FastApiValidationErrorItem[] | string | Record<string, unknown>;
}

export interface AiAnswerItem {
  content: string;
  answer?: string | null;
  quotes?: string[];
  sources: number[];
}

export type AiAnswerStatus =
  | 'extractive'
  | 'generated'
  | 'test'
  | 'insufficient'
  | 'unavailable'
  | 'invalid_response'
  | 'rate_limited';

export interface AiAnswer {
  status: AiAnswerStatus;
  sources: SearchHit[];
  items?: AiAnswerItem[];
  tokens?: number | null;
}

export type AiTutorTask =
  | 'beginner'
  | 'detailed'
  | 'derivation'
  | 'numerical'
  | 'formulas'
  | 'summary'
  | 'flashcards'
  | 'practice'
  | 'diagnostic'
  | 'mistake'
  | 'doubt'
  | 'concepts';

export interface AiLessonRequest extends AiAskRequest {
  student: string;
  topic: string;
  task?: AiTutorTask;
  concepts?: string[];
  step?: number;
  wait?: boolean;
}

export interface AiTeaching {
  topic: string;
  difficulty: string;
  mastery: number | null;
  response: AiAnswer;
  next_step: number | null;
}

export type AiWorkflowIntent = 'review' | 'tutor' | 'quiz' | 'assess' | 'plan' | 'recover';

export interface AiWorkflowAction {
  lesson: AiLessonRequest;
  intent?: AiWorkflowIntent | null;
  assessment?: AssessmentInput | null;
  plan?: OptimizeRequest | null;
  report?: RecoveryReport | null;
  plan_id?: number | null;
  max_steps?: number;
}

export interface AiWorkflowOutcome {
  intent: AiWorkflowIntent;
  status?: 'done' | 'limit' | 'unavailable';
  engine?: string;
  log?: string[];
  path?: string[];
  review?: string[];
  estimate?: MasteryEstimate | null;
  teaching?: AiTeaching | null;
  change?: PlanChangeResponse | null;
}

// --- Public-only Gemini Tutor, Lectures, Revision & Calendar ---

export interface PublicTutorRequest {
  question: string;
  public_passage: string;
  task?: AiTutorTask;
  consent_public_gemini: boolean;
}

export interface PublicTutorResult {
  status: string;
  items?: AiAnswerItem[];
  excerpt: string;
  tokens?: number | null;
}

export interface YouTubeLectureRequest {
  url: string;
  source: string;
  language?: string;
}

export type RevisionMode = 'notes' | 'formulas' | 'examples';
export type RevisionFormat = 'tex' | 'pdf';

export interface AgendaEvent {
  uid: string;
  title: string;
  kind: string;
  status: string;
  start: string;
  end: string;
}

export interface AgendaResponse {
  sequence: number;
  events: AgendaEvent[];
}

// --- Course Analysis, Auto-Planning & Source Comparison ---

export interface AnalysisReference {
  document_id: number;
  kind: string;
  page: number;
  start_seconds?: number | null;
  end_seconds?: number | null;
  video_id?: string | null;
}

export interface AnalysisPageCheck {
  usable: boolean;
  score: number;
  reason: string;
  document_id: number;
  page: number;
}

export interface DiscoveredConcept {
  name: string;
  aliases: string[];
  evidence: AnalysisReference[];
  score: number;
}

export interface PrerequisiteSuggestion {
  parent: string;
  child: string;
  confidence: number;
  explanation: string;
  source: AnalysisReference;
}

export interface CrossSourceMatch {
  left: AnalysisReference;
  question: string;
  right: AnalysisReference;
  other_question?: string | null;
  shared: string[];
  score: number;
}

export interface CourseAnalysisReviewRequest {
  student: string;
  limit?: number;
  save_topics?: boolean;
  accept?: [string, string][];
}

export interface CourseAnalysisReport {
  checks: AnalysisPageCheck[];
  concepts: DiscoveredConcept[];
  graph: GraphResponse;
  suggestions: PrerequisiteSuggestion[];
  history: PyqHistoryResponse;
  connections: CrossSourceMatch[];
  targets: OptimizerTopicInput[];
  mastery_known: string[];
  method: string;
}

export interface AutoPlanRequest extends CourseAnalysisReviewRequest {
  available_minutes: number;
  revision_minutes?: number;
  break_minutes?: number;
  algorithm?: OptimizerAlgorithm;
}

export interface SourceComparisonResult {
  status: string;
  hits: SearchHit[];
  missing: string[];
}

// --- UI editable types ---

export interface EditableTopic {
  id: string;
  name: string;
  weight: string;
  masteryPercent: string;
  minutes: string;
  requires: string[];
}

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

export type ActiveTab =
  | 'dashboard'
  | 'documents'
  | 'graph'
  | 'pyq'
  | 'mastery'
  | 'planner'
  | 'compare'
  | 'tutor'
  | 'guide';

export type ApiHealthStatus = 'checking' | 'online' | 'offline';
