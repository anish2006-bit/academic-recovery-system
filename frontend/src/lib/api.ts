import {
  AgendaResponse,
  AiAnswer,
  AiAskRequest,
  AiAvailability,
  AiLessonRequest,
  AiSearchQuery,
  AiSolveRequest,
  AiSolveResult,
  AiTeaching,
  AiWorkflowAction,
  AiWorkflowOutcome,
  AssessmentInput,
  AuthAccess,
  AuthCredentials,
  AuthIdentity,
  AutoPlanRequest,
  ComparisonResult,
  CourseAnalysisReport,
  CourseAnalysisReviewRequest,
  CourseInput,
  CoursePatch,
  CourseView,
  DiagnosticGrade,
  DiagnosticSubmission,
  DocumentKind,
  DocumentPatch,
  DocumentView,
  FastApiValidationErrorItem,
  GraphNode,
  GraphResponse,
  HealthResponse,
  MasteryEstimate,
  MasteryProfile,
  NewDiagnosticQuestion,
  OptimizeRequest,
  OptimizerAlgorithm,
  PdfPage,
  PlanChangeResponse,
  PlanRequest,
  PlanResponse,
  PublicTutorRequest,
  PublicTutorResult,
  PyqHistoryResponse,
  PyqPattern,
  RecoveryReport,
  RevisionFormat,
  RevisionMode,
  SavedPlan,
  SearchHit,
  SourceComparisonResult,
  StoredDiagnosticQuestion,
  StoredPage,
  TopicPatch,
  TopicRequest,
  YouTubeLectureRequest,
} from '../types/api';
import {
  BinaryDownload,
  extractFilenameFromDisposition,
  sanitizeFilenameSegment,
} from './downloads';

export class ApiError extends Error {
  status: number | null;
  kind:
    | 'validation'
    | 'offline'
    | 'payload'
    | 'conflict'
    | 'not_found'
    | 'unauthorized'
    | 'forbidden'
    | 'rate_limited'
    | 'unavailable'
    | 'timeout'
    | 'server';
  actionHint: string;
  details: string[];
  rawBody?: unknown;

  constructor(options: {
    message: string;
    status: number | null;
    kind: ApiError['kind'];
    actionHint: string;
    details?: string[];
    rawBody?: unknown;
  }) {
    super(options.message);
    this.name = 'ApiError';
    this.status = options.status;
    this.kind = options.kind;
    this.actionHint = options.actionHint;
    this.details = options.details ?? [];
    this.rawBody = options.rawBody;
  }
}

// --- In-memory bearer token state (never persisted to storage or URLs) ---

let currentAccessToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAuthToken(token: string | null): void {
  currentAccessToken = token;
}

export function getAuthToken(): string | null {
  return currentAccessToken;
}

export function setOnUnauthorized(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

function buildAuthHeaders(includeAuth: boolean, headers?: HeadersInit): Headers {
  const merged = new Headers(headers);
  if (!merged.has('Accept')) merged.set('Accept', 'application/json');
  if (includeAuth && currentAccessToken) {
    merged.set('Authorization', `Bearer ${currentAccessToken}`);
  }
  return merged;
}

function formatLocation(loc: (string | number)[], topics?: Pick<TopicRequest, 'name'>[]): string {
  const cleaned = loc.filter((part) => part !== 'body');
  if (cleaned.length === 0) return 'Request';
  if (cleaned[0] === 'topics' && typeof cleaned[1] === 'number') {
    const topicName = topics?.[cleaned[1]]?.name;
    const label = topicName ? `Topic "${topicName}"` : `Topic #${cleaned[1] + 1}`;
    const field = cleaned.slice(2).join('.');
    return field ? `${label} (${field})` : label;
  }
  return cleaned.join('.');
}

function cleanPydanticMessage(msg: string): string {
  return msg.replace(/^Value error,\s*/i, '');
}

function getValidationActionHint(messages: string[]): string {
  const joined = messages.join(' ').toLowerCase();
  if (joined.includes('ocr') || joined.includes('selectable text')) {
    return 'Use the original PDF if possible. Check the scan quality and Windows OCR language pack.';
  }
  if (joined.includes('overlap')) {
    return 'Keep overlap below the chunk size and leave a stride of at least 10%.';
  }
  if (joined.includes('cyclic') || joined.includes('cycle')) {
    return 'Remove one prerequisite edge in the cycle so topics form a valid dependency order, then retry.';
  }
  if (joined.includes('saved prerequisites')) {
    return 'Include all prerequisites saved in the course knowledge graph for each topic before optimizing.';
  }
  if (joined.includes('unknown prerequisite') || joined.includes('missing')) {
    return 'Ensure every prerequisite matches an existing topic name.';
  }
  if (joined.includes('unique topic') || joined.includes('duplicate topic')) {
    return 'Give each topic a distinct name before submitting.';
  }
  if (joined.includes('multiple')) {
    return 'Use study durations that are multiples of 15 minutes (15, 30, 45, 60, ...).';
  }
  if (joined.includes('stride')) {
    return 'Ensure overlap is smaller than chunk size and leaves a stride of at least 10%.';
  }
  if (joined.includes('pdf') || joined.includes('encrypted') || joined.includes('500 pages')) {
    return 'Use an unlocked PDF up to 100 MB and 500 pages. Scans use local Windows OCR.';
  }
  return 'Check the highlighted fields, fix the invalid value, and try again.';
}

async function parseErrorResponse(
  response: Response,
  topics?: Pick<TopicRequest, 'name'>[],
): Promise<ApiError> {
  let body: unknown = null;
  let textFallback = '';

  try {
    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      body = await response.json();
    } else {
      textFallback = await response.text();
    }
  } catch {
    // Fall back to status text below
  }

  if (response.status === 401) {
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
        ? (body as { detail: string }).detail
        : 'Login required';
    return new ApiError({
      message: detail,
      status: 401,
      kind: 'unauthorized',
      actionHint: detail === 'Invalid credentials'
        ? 'Check the exact username, including any trailing punctuation. Passwords are case-sensitive.'
        : 'Sign in with your account credentials to continue.',
      rawBody: body,
    });
  }

  if (response.status === 403) {
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
        ? (body as { detail: string }).detail
        : 'Access denied';
    return new ApiError({
      message: detail,
      status: 403,
      kind: 'forbidden',
      actionHint: 'You do not have permission for this resource. Confirm you are signed into the owning account.',
      rawBody: body,
    });
  }

  if (response.status === 429) {
    const retryAfter = response.headers.get('retry-after');
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
        ? (body as { detail: string }).detail
        : 'Rate limit or concurrency limit reached.';
    return new ApiError({
      message: detail,
      status: 429,
      kind: 'rate_limited',
      actionHint: retryAfter
        ? `Wait ${retryAfter} seconds before trying again.`
        : 'Wait briefly and retry once the current request finishes.',
      rawBody: body,
    });
  }

  if (response.status === 504) {
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
        ? (body as { detail: string }).detail
        : 'Request timed out waiting for local processing.';
    return new ApiError({
      message: detail,
      status: 504,
      kind: 'timeout',
      actionHint:
        'Local processing timed out. Try a smaller page range or retry digital pages with OCR disabled.',
      rawBody: body ?? textFallback,
    });
  }

  if (response.status === 502) {
    return new ApiError({
      message: 'Backend API is unreachable through the local /api proxy.',
      status: response.status,
      kind: 'offline',
      actionHint:
        'Start the advanced backend on port 8002 using `.venv\\advanced\\Scripts\\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8002`, then retry.',
      details: textFallback ? [textFallback.slice(0, 200)] : [],
      rawBody: body ?? textFallback,
    });
  }

  if (response.status === 503) {
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
        ? (body as { detail: string }).detail
        : 'Service temporarily unavailable.';
    const lower = detail.toLowerCase();
    const actionHint = lower.includes('ocr')
      ? 'Check the installed Windows OCR language pack. Digital pages can be imported with OCR disabled.'
      : lower.includes('tectonic') || lower.includes('pdf')
      ? 'PDF export requires ENABLE_LOCAL_PDF=1 and cached Tectonic on the backend. Download the .tex source instead.'
      : lower.includes('whisper') || lower.includes('speech') || lower.includes('transcrib')
        ? 'Recording transcription requires optional requirements-speech.txt and a local WHISPER_MODEL_DIR CTranslate2 model.'
        : lower.includes('youtube') || lower.includes('caption')
          ? 'YouTube caption import requires backend YOUTUBE_CAPTION_TOKEN and YOUTUBE_ACCOUNT_ID. Upload a manual transcript instead.'
          : 'Retry with BM25 keyword search (rerank disabled) or configure the missing local dependency on the backend.';
    return new ApiError({
      message: detail,
      status: 503,
      kind: 'unavailable',
      actionHint,
      rawBody: body ?? textFallback,
    });
  }

  if (response.status === 404) {
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
        ? (body as { detail: string }).detail
        : 'Requested resource was not found.';
    return new ApiError({
      message: detail,
      status: 404,
      kind: 'not_found',
      actionHint: 'Refresh the list to verify the course, document, topic, or plan ID still exists.',
      rawBody: body,
    });
  }

  if (response.status === 409) {
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
        ? (body as { detail: string }).detail
        : 'Operation conflicts with existing records.';
    return new ApiError({
      message: detail,
      status: 409,
      kind: 'conflict',
      actionHint:
        'If deleting a topic, remove dependent edges first. For recovery conflicts, refresh revision history to sync the latest pending session ID.',
      rawBody: body,
    });
  }

  if (response.status === 413) {
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
        ? (body as { detail: string }).detail
        : 'Uploaded payload exceeds the maximum allowed size.';
    const isMedia = detail.toLowerCase().includes('hour') || detail.toLowerCase().includes('recording') || detail.toLowerCase().includes('duration');
    return new ApiError({
      message: detail,
      status: 413,
      kind: 'payload',
      actionHint: isMedia
        ? 'Recordings are limited to 100 MiB and 3 hours. Trim or compress the file locally before retrying.'
        : 'Select a smaller PDF (100 MB or less) or split the document locally.',
      rawBody: body,
    });
  }

  if (response.status === 422 && body && typeof body === 'object' && 'detail' in body) {
    const detail = (body as { detail: unknown }).detail;
    if (Array.isArray(detail)) {
      const items = detail as FastApiValidationErrorItem[];
      const formatted = items.map((item) => {
        const msg = cleanPydanticMessage(item.msg || 'Invalid value');
        const locLabel = Array.isArray(item.loc) ? formatLocation(item.loc, topics) : 'Request';
        return locLabel === 'Request' ? msg : `${locLabel}: ${msg}`;
      });
      return new ApiError({
        message: formatted[0] || 'Validation failed for this request.',
        status: 422,
        kind: 'validation',
        actionHint: getValidationActionHint(formatted),
        details: formatted,
        rawBody: body,
      });
    }
    if (typeof detail === 'string') {
      return new ApiError({
        message: cleanPydanticMessage(detail),
        status: 422,
        kind: 'validation',
        actionHint: getValidationActionHint([detail]),
        details: [cleanPydanticMessage(detail)],
        rawBody: body,
      });
    }
    if (detail && typeof detail === 'object') {
      const obj = detail as { missing?: string[] };
      const msg =
        Array.isArray(obj.missing) && obj.missing.length > 0
          ? `Missing prerequisite references: ${obj.missing.join(', ')}`
          : JSON.stringify(detail);
      return new ApiError({
        message: msg,
        status: 422,
        kind: 'validation',
        actionHint: getValidationActionHint([msg]),
        details: [msg],
        rawBody: body,
      });
    }
  }

  const genericDetail =
    body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
      ? (body as { detail: string }).detail
      : textFallback || response.statusText || 'Unexpected server error';

  return new ApiError({
    message: `Request failed (HTTP ${response.status}): ${genericDetail.slice(0, 240)}`,
    status: response.status,
    kind: 'server',
    actionHint: 'Check the backend terminal output on port 8002 for details, then try again.',
    rawBody: body ?? textFallback,
  });
}

function toOfflineError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  const rawMessage = err instanceof Error ? err.message : 'Network request failed';
  return new ApiError({
    message: 'Could not reach the Academic Recovery API.',
    status: null,
    kind: 'offline',
    actionHint:
      'Start the backend at http://127.0.0.1:8002 using `.venv\\advanced\\Scripts\\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8002`, then click Retry.',
    details: [rawMessage],
  });
}

async function fetchJson<T>(
  url: string,
  init: RequestInit = {},
  options: { topics?: Pick<TopicRequest, 'name'>[]; auth?: boolean } = {},
): Promise<T> {
  const includeAuth = options.auth !== false;
  try {
    const response = await fetch(url, {
      ...init,
      headers: buildAuthHeaders(includeAuth, init.headers),
    });
    if (!response.ok) {
      const err = await parseErrorResponse(response, options.topics);
      if (response.status === 401 && includeAuth && unauthorizedHandler) {
        unauthorizedHandler();
      }
      throw err;
    }
    return (await response.json()) as T;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw toOfflineError(err);
  }
}

async function fetchVoid(
  url: string,
  init: RequestInit = {},
  includeAuth = true,
): Promise<void> {
  try {
    const response = await fetch(url, {
      ...init,
      headers: buildAuthHeaders(includeAuth, init.headers),
    });
    if (!response.ok) {
      const err = await parseErrorResponse(response);
      if (response.status === 401 && includeAuth && unauthorizedHandler) {
        unauthorizedHandler();
      }
      throw err;
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw toOfflineError(err);
  }
}

// --- Authentication ---

export async function registerAccount(
  credentials: AuthCredentials,
  signal?: AbortSignal,
): Promise<AuthAccess> {
  return fetchJson<AuthAccess>(
    '/api/auth/register',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
      signal,
    },
    { auth: false },
  );
}

export async function loginAccount(
  credentials: AuthCredentials,
  signal?: AbortSignal,
): Promise<AuthAccess> {
  return fetchJson<AuthAccess>(
    '/api/auth/login',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(credentials),
      signal,
    },
    { auth: false },
  );
}

export async function restoreAccount(): Promise<AuthAccess | null> {
  return fetchJson<AuthAccess | null>(
    '/api/auth/restore',
    { method: 'POST', headers: { 'X-Recovery-Restore': '1' }, cache: 'no-store' },
    { auth: false },
  );
}

export async function fetchCurrentAccount(signal?: AbortSignal): Promise<AuthIdentity> {
  return fetchJson<AuthIdentity>('/api/auth/me', { method: 'GET', signal });
}

export async function logoutAccount(signal?: AbortSignal): Promise<void> {
  return fetchVoid('/api/auth/logout', { method: 'POST', signal }, true);
}

// --- Original stateless public endpoints ---

export async function checkApiHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return fetchJson<HealthResponse>('/api/health', { method: 'GET', signal }, { auth: false });
}

export async function requestStudyPlan(
  payload: PlanRequest,
  signal?: AbortSignal,
): Promise<PlanResponse> {
  return fetchJson<PlanResponse>(
    '/api/plan',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
    { topics: payload.topics, auth: false },
  );
}

type PdfInput = Blob | ArrayBuffer | Uint8Array;
type ProgressHandler = (message: string) => void;

async function postPdf<T>(
  url: string,
  file: PdfInput,
  auth: boolean,
  signal?: AbortSignal,
  onProgress?: ProgressHandler,
): Promise<T> {
  const headers = new Headers({ 'Content-Type': 'application/pdf' });
  const poll = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  if (onProgress && typeof globalThis.crypto?.randomUUID === 'function') {
    const job = crypto.randomUUID();
    headers.set('X-Pdf-Job', job);
    const update = async () => {
      try {
        const state = await fetchJson<{ stage: string; completed: number; total: number }>(
          '/api/pdf-progress',
          { headers: { 'X-Pdf-Job': job }, signal: poll.signal, cache: 'no-store' },
          { auth: false },
        );
        if (!poll.signal.aborted && state.stage !== 'Idle') {
          onProgress(state.total ? state.stage + ' (' + state.completed + '/' + state.total + ' pages)' : state.stage);
        }
      } catch {
        // A progress check must never cancel the upload or mask its error.
      }
      if (!poll.signal.aborted) timer = setTimeout(update, 1000);
    };
    timer = setTimeout(update, 750);
  }
  try {
    return await fetchJson<T>(url, {
      method: 'POST', headers, signal,
      body: file instanceof Uint8Array ? file.slice().buffer : file,
    }, { auth });
  } finally {
    poll.abort();
    clearTimeout(timer);
  }
}

export async function extractPdfPages(
  fileBytes: PdfInput,
  options: { ocr?: boolean; signal?: AbortSignal; onProgress?: ProgressHandler } = {},
): Promise<PdfPage[]> {
  const suffix = options.ocr === undefined ? '' : '?ocr=' + options.ocr;
  return postPdf('/api/pages' + suffix, fileBytes, true, options.signal, options.onProgress);
}

// --- Courses & Students ---

export async function listCourses(signal?: AbortSignal): Promise<CourseView[]> {
  return fetchJson<CourseView[]>('/api/courses', { method: 'GET', signal });
}

export async function createCourse(input: CourseInput, signal?: AbortSignal): Promise<CourseView> {
  return fetchJson<CourseView>('/api/courses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
}

export async function patchCourse(
  courseId: number,
  patch: CoursePatch,
  signal?: AbortSignal,
): Promise<CourseView> {
  return fetchJson<CourseView>(`/api/courses/${courseId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
    signal,
  });
}

export async function deleteCourse(courseId: number, signal?: AbortSignal): Promise<void> {
  return fetchVoid(`/api/courses/${courseId}`, { method: 'DELETE', signal });
}

export async function listStudents(signal?: AbortSignal): Promise<string[]> {
  return fetchJson<string[]>('/api/students', { method: 'GET', signal });
}

export async function listSavedPlans(
  courseId: number,
  student: string,
  signal?: AbortSignal,
): Promise<SavedPlan[]> {
  const params = new URLSearchParams({ student });
  return fetchJson<SavedPlan[]>(`/api/courses/${courseId}/plans?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

// --- Course Documents & Retrieval ---

export interface UploadDocumentOptions {
  source: string;
  kind?: DocumentKind;
  year?: number | null;
  size?: number;
  overlap?: number;
  ocr?: boolean;
  onProgress?: ProgressHandler;
}

export async function uploadCourseDocument(
  courseId: number,
  fileBytes: PdfInput,
  options: UploadDocumentOptions,
  signal?: AbortSignal,
): Promise<DocumentView> {
  const params = new URLSearchParams({ source: options.source });
  if (options.kind) params.set('kind', options.kind);
  if (options.year !== undefined && options.year !== null) params.set('year', String(options.year));
  if (options.size !== undefined) params.set('size', String(options.size));
  if (options.overlap !== undefined) params.set('overlap', String(options.overlap));
  if (options.ocr !== undefined) params.set('ocr', String(options.ocr));
  return postPdf("/api/courses/" + courseId + "/documents?" + params.toString(),
    fileBytes, true, signal, options.onProgress);
}

export async function listCourseDocuments(
  courseId: number,
  signal?: AbortSignal,
): Promise<DocumentView[]> {
  return fetchJson<DocumentView[]>(`/api/courses/${courseId}/documents`, {
    method: 'GET',
    signal,
  });
}

export async function patchCourseDocument(
  courseId: number,
  documentId: number,
  patch: DocumentPatch,
  signal?: AbortSignal,
): Promise<DocumentView> {
  return fetchJson<DocumentView>(`/api/courses/${courseId}/documents/${documentId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
    signal,
  });
}

export async function deleteCourseDocument(
  courseId: number,
  documentId: number,
  signal?: AbortSignal,
): Promise<void> {
  return fetchVoid(`/api/courses/${courseId}/documents/${documentId}`, {
    method: 'DELETE',
    signal,
  });
}

export async function fetchDocumentPages(
  courseId: number,
  documentId: number,
  signal?: AbortSignal,
): Promise<StoredPage[]> {
  return fetchJson<StoredPage[]>(`/api/courses/${courseId}/documents/${documentId}/pages`, {
    method: 'GET',
    signal,
  });
}

export async function searchCourseDocuments(
  courseId: number,
  query: string,
  options: { k?: number; hybrid?: boolean } = {},
  signal?: AbortSignal,
): Promise<SearchHit[]> {
  const params = new URLSearchParams({ q: query });
  if (options.k !== undefined) params.set('k', String(options.k));
  if (options.hybrid !== undefined) params.set('hybrid', String(options.hybrid));
  return fetchJson<SearchHit[]>(`/api/courses/${courseId}/search?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

// --- Knowledge Graph ---

export async function fetchCourseGraph(
  courseId: number,
  options: { student?: string; targets?: string[] } = {},
  signal?: AbortSignal,
): Promise<GraphResponse> {
  const params = new URLSearchParams();
  if (options.student?.trim()) params.set('student', options.student.trim());
  for (const target of options.targets ?? []) {
    if (target.trim()) params.append('target', target.trim());
  }
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return fetchJson<GraphResponse>(`/api/courses/${courseId}/graph${suffix}`, {
    method: 'GET',
    signal,
  });
}

export async function upsertCourseGraph(
  courseId: number,
  nodes: GraphNode[],
  signal?: AbortSignal,
): Promise<GraphResponse> {
  return fetchJson<GraphResponse>(`/api/courses/${courseId}/graph`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(nodes),
    signal,
  });
}

export async function patchCourseTopic(
  courseId: number,
  originalTopicName: string,
  patch: TopicPatch,
  signal?: AbortSignal,
): Promise<GraphResponse> {
  return fetchJson<GraphResponse>(
    `/api/courses/${courseId}/graph/${encodeURIComponent(originalTopicName)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
      signal,
    },
  );
}

export async function deleteCourseTopic(
  courseId: number,
  topicName: string,
  signal?: AbortSignal,
): Promise<void> {
  return fetchVoid(`/api/courses/${courseId}/graph/${encodeURIComponent(topicName)}`, {
    method: 'DELETE',
    signal,
  });
}

// --- Previous-Year Question Analytics ---

export async function fetchPyqHistory(
  courseId: number,
  options: {
    decay?: number;
    threshold?: number;
    years?: number[];
    pattern?: PyqPattern;
  } = {},
  signal?: AbortSignal,
): Promise<PyqHistoryResponse> {
  const params = new URLSearchParams();
  if (options.decay !== undefined) params.set('decay', String(options.decay));
  if (options.threshold !== undefined) params.set('threshold', String(options.threshold));
  if (options.pattern) params.set('pattern', options.pattern);
  for (const year of options.years ?? []) {
    params.append('years', String(year));
  }
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return fetchJson<PyqHistoryResponse>(`/api/courses/${courseId}/pyq${suffix}`, {
    method: 'GET',
    signal,
  });
}

// --- Student Mastery & Diagnostics ---

export async function submitAssessment(
  courseId: number,
  input: AssessmentInput,
  signal?: AbortSignal,
): Promise<MasteryEstimate> {
  return fetchJson<MasteryEstimate>(`/api/courses/${courseId}/assessments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
    signal,
  });
}

export async function fetchMasteryProfile(
  courseId: number,
  student: string,
  signal?: AbortSignal,
): Promise<MasteryProfile> {
  const params = new URLSearchParams({ student });
  return fetchJson<MasteryProfile>(`/api/courses/${courseId}/mastery?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function createDiagnosticQuestion(
  courseId: number,
  question: NewDiagnosticQuestion,
  signal?: AbortSignal,
): Promise<StoredDiagnosticQuestion> {
  return fetchJson<StoredDiagnosticQuestion>(`/api/courses/${courseId}/diagnostics`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(question),
    signal,
  });
}

export async function listDiagnosticQuestions(
  courseId: number,
  topic?: string,
  signal?: AbortSignal,
): Promise<StoredDiagnosticQuestion[]> {
  const params = new URLSearchParams();
  if (topic?.trim()) params.set('topic', topic.trim());
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return fetchJson<StoredDiagnosticQuestion[]>(`/api/courses/${courseId}/diagnostics${suffix}`, {
    method: 'GET',
    signal,
  });
}

export async function gradeDiagnosticQuestion(
  courseId: number,
  questionId: number,
  submission: DiagnosticSubmission,
  signal?: AbortSignal,
): Promise<DiagnosticGrade> {
  return fetchJson<DiagnosticGrade>(
    `/api/courses/${courseId}/diagnostics/${questionId}/grade`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(submission),
      signal,
    },
  );
}

// --- Optimizer, Adaptive Recovery & Read-Only Comparison ---

export async function optimizeCoursePlan(
  courseId: number,
  payload: OptimizeRequest,
  signal?: AbortSignal,
): Promise<PlanChangeResponse> {
  return fetchJson<PlanChangeResponse>(
    `/api/courses/${courseId}/optimize`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
    { topics: payload.topics },
  );
}

export async function compareCoursePlans(
  courseId: number,
  payload: Omit<OptimizeRequest, 'algorithm'>,
  lostMinutes?: number | null,
  signal?: AbortSignal,
): Promise<Record<OptimizerAlgorithm, ComparisonResult>> {
  const params = new URLSearchParams();
  if (lostMinutes !== undefined && lostMinutes !== null) {
    params.set('lost_minutes', String(lostMinutes));
  }
  const suffix = params.toString() ? `?${params.toString()}` : '';
  return fetchJson<Record<OptimizerAlgorithm, ComparisonResult>>(
    `/api/courses/${courseId}/compare${suffix}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    },
    { topics: payload.topics },
  );
}

export async function recoverPlanSession(
  planId: number,
  report: RecoveryReport,
  signal?: AbortSignal,
): Promise<PlanChangeResponse> {
  return fetchJson<PlanChangeResponse>(`/api/plans/${planId}/recover`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report),
    signal,
  });
}

export async function fetchPlanRevisions(
  planId: number,
  signal?: AbortSignal,
): Promise<PlanChangeResponse[]> {
  return fetchJson<PlanChangeResponse[]>(`/api/plans/${planId}/revisions`, {
    method: 'GET',
    signal,
  });
}

// --- AI Assistance, Search, Tutor, Workflow & Solver ---

export async function fetchAiStatus(
  probe = false,
  signal?: AbortSignal,
): Promise<AiAvailability> {
  const suffix = probe ? '?probe=true' : '';
  return fetchJson<AiAvailability>(`/api/ai/status${suffix}`, { method: 'GET', signal });
}

export async function solveStudyProblem(
  problem: AiSolveRequest,
  signal?: AbortSignal,
): Promise<AiSolveResult> {
  return fetchJson<AiSolveResult>(
    '/api/ai/solve',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(problem),
      signal,
    },
    { topics: problem.topics },
  );
}

export async function aiSearchCourseDocuments(
  courseId: number,
  query: AiSearchQuery,
  signal?: AbortSignal,
): Promise<SearchHit[]> {
  return fetchJson<SearchHit[]>(`/api/courses/${courseId}/ai/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
    signal,
  });
}

export async function askCourseDocuments(
  courseId: number,
  request: AiAskRequest,
  signal?: AbortSignal,
): Promise<AiAnswer> {
  return fetchJson<AiAnswer>(`/api/courses/${courseId}/ai/ask`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
}

export async function tutorCourseTopic(
  courseId: number,
  lesson: AiLessonRequest,
  signal?: AbortSignal,
): Promise<AiTeaching> {
  return fetchJson<AiTeaching>(`/api/courses/${courseId}/ai/tutor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(lesson),
    signal,
  });
}

export async function runCourseWorkflow(
  courseId: number,
  action: AiWorkflowAction,
  signal?: AbortSignal,
): Promise<AiWorkflowOutcome> {
  return fetchJson<AiWorkflowOutcome>(`/api/courses/${courseId}/ai/workflow`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(action),
    signal,
  });
}

// --- Public-only Gemini Tutor, Lectures, Revision Exports & Calendar ---

export async function runPublicTutor(
  request: PublicTutorRequest,
  signal?: AbortSignal,
): Promise<PublicTutorResult> {
  return fetchJson<PublicTutorResult>('/api/ai/public-tutor', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
    signal,
  });
}

export async function uploadLectureTranscript(
  courseId: number,
  text: string,
  options: { source: string; url?: string | null },
  signal?: AbortSignal,
): Promise<DocumentView> {
  const params = new URLSearchParams({ source: options.source });
  if (options.url?.trim()) params.set('url', options.url.trim());
  return fetchJson<DocumentView>(`/api/courses/${courseId}/lectures/transcript?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    body: text,
    signal,
  });
}

export async function importYouTubeLecture(
  courseId: number,
  payload: YouTubeLectureRequest,
  signal?: AbortSignal,
): Promise<DocumentView> {
  return fetchJson<DocumentView>(`/api/courses/${courseId}/lectures/youtube`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
}

export async function uploadLectureRecording(
  courseId: number,
  fileBytes: ArrayBuffer | Uint8Array,
  source: string,
  signal?: AbortSignal,
): Promise<DocumentView> {
  const params = new URLSearchParams({ source });
  const bodyBytes =
    fileBytes instanceof Uint8Array ? fileBytes.slice().buffer : fileBytes.slice(0);
  return fetchJson<DocumentView>(`/api/courses/${courseId}/lectures/recording?${params.toString()}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: bodyBytes,
    signal,
  });
}

export async function recommendLectures(
  courseId: number,
  topic: string,
  k = 5,
  signal?: AbortSignal,
): Promise<SearchHit[]> {
  const params = new URLSearchParams({
    topic: topic.trim(),
    k: String(Math.min(20, Math.max(1, Math.round(k)))),
  });
  return fetchJson<SearchHit[]>(`/api/courses/${courseId}/lectures/recommend?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

async function fetchBinaryDownload(
  url: string,
  accept: string,
  fallbackFilename: string,
  signal?: AbortSignal,
): Promise<BinaryDownload> {
  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: buildAuthHeaders(true, { Accept: accept }),
      signal,
    });
    if (!response.ok) {
      const err = await parseErrorResponse(response);
      if (response.status === 401 && unauthorizedHandler) {
        unauthorizedHandler();
      }
      throw err;
    }
    const blob = await response.blob();
    const filename = extractFilenameFromDisposition(
      response.headers.get('content-disposition'),
      fallbackFilename,
    );
    return {
      blob,
      filename,
      contentType: response.headers.get('content-type') || accept,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw toOfflineError(err);
  }
}

export async function downloadRevisionExport(
  courseId: number,
  options: {
    topic: string;
    mode: RevisionMode;
    format: RevisionFormat;
    generate?: boolean;
  },
  signal?: AbortSignal,
): Promise<BinaryDownload> {
  const params = new URLSearchParams({
    topic: options.topic.trim(),
    mode: options.mode,
    format: options.format,
    generate: options.generate ? 'true' : 'false',
  });
  const accept = options.format === 'pdf' ? 'application/pdf' : 'application/x-tex';
  const fallback = `${sanitizeFilenameSegment(options.topic, 'revision')}-${options.mode}.${options.format}`;
  return fetchBinaryDownload(
    `/api/courses/${courseId}/revision?${params.toString()}`,
    accept,
    fallback,
    signal,
  );
}

export async function fetchPlanAgenda(
  planId: number,
  startAtIso: string,
  signal?: AbortSignal,
): Promise<AgendaResponse> {
  const params = new URLSearchParams({ start_at: startAtIso });
  return fetchJson<AgendaResponse>(`/api/plans/${planId}/agenda?${params.toString()}`, {
    method: 'GET',
    signal,
  });
}

export async function downloadPlanCalendarIcs(
  planId: number,
  startAtIso: string,
  signal?: AbortSignal,
): Promise<BinaryDownload> {
  const params = new URLSearchParams({ start_at: startAtIso });
  return fetchBinaryDownload(
    `/api/plans/${planId}/calendar.ics?${params.toString()}`,
    'text/calendar',
    `study-plan-${planId}.ics`,
    signal,
  );
}

// --- Course Analysis, Auto-Plan & Source Comparison ---

export async function reanalyseCourse(
  courseId: number,
  payload: CourseAnalysisReviewRequest,
  signal?: AbortSignal,
): Promise<CourseAnalysisReport> {
  return fetchJson<CourseAnalysisReport>(`/api/courses/${courseId}/reanalyse`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
}

export async function autoPlanCourse(
  courseId: number,
  payload: AutoPlanRequest,
  signal?: AbortSignal,
): Promise<PlanChangeResponse> {
  return fetchJson<PlanChangeResponse>(`/api/courses/${courseId}/auto-plan`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });
}

export async function compareCourseSources(
  courseId: number,
  query: AiSearchQuery,
  signal?: AbortSignal,
): Promise<SourceComparisonResult> {
  return fetchJson<SourceComparisonResult>(`/api/courses/${courseId}/compare-sources`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(query),
    signal,
  });
}
