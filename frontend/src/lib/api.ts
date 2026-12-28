import {
  FastApiValidationErrorItem,
  HealthResponse,
  PdfPage,
  PlanRequest,
  PlanResponse,
  TopicRequest,
} from '../types/api';

export class ApiError extends Error {
  status: number | null;
  kind: 'validation' | 'offline' | 'payload' | 'server';
  actionHint: string;
  details: string[];
  rawBody?: unknown;

  constructor(options: {
    message: string;
    status: number | null;
    kind: 'validation' | 'offline' | 'payload' | 'server';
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

function formatLocation(loc: (string | number)[], topics?: TopicRequest[]): string {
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
  if (joined.includes('cyclic')) {
    return 'Remove one prerequisite edge in the cycle so every topic forms a valid dependency order, then recalculate.';
  }
  if (joined.includes('unknown prerequisite')) {
    return 'Remove or rename the missing prerequisite so every dependency matches an existing topic name.';
  }
  if (joined.includes('unique topic')) {
    return 'Give each topic a distinct name before requesting a plan.';
  }
  if (joined.includes('pdf') || joined.includes('encrypted') || joined.includes('200 pages')) {
    return 'Choose an unencrypted, valid PDF file up to 200 pages and 10 MB.';
  }
  return 'Check the highlighted fields, fix the invalid value, and try again.';
}

async function parseErrorResponse(response: Response, topics?: TopicRequest[]): Promise<ApiError> {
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
    // Ignore parse errors; fall back to status text
  }

  // Vite dev proxy returns 502/504 when http://127.0.0.1:8000 is unreachable
  if (response.status === 502 || response.status === 504 || response.status === 503) {
    return new ApiError({
      message: 'Backend API is unreachable through the local /api proxy.',
      status: response.status,
      kind: 'offline',
      actionHint: 'Start the backend by running start.cmd from the project root, wait until port 8000 is ready, then retry.',
      details: textFallback ? [textFallback.slice(0, 200)] : [],
      rawBody: body ?? textFallback,
    });
  }

  if (response.status === 413) {
    const detail =
      body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
        ? (body as { detail: string }).detail
        : 'Maximum PDF size is 10 MB.';
    return new ApiError({
      message: detail,
      status: 413,
      kind: 'payload',
      actionHint: 'Select a smaller PDF (10 MB or less) or split the document into parts locally.',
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
  }

  const genericDetail =
    body && typeof body === 'object' && 'detail' in body && typeof (body as { detail: unknown }).detail === 'string'
      ? (body as { detail: string }).detail
      : textFallback || response.statusText || 'Unexpected server error';

  return new ApiError({
    message: `Request failed (HTTP ${response.status}): ${genericDetail.slice(0, 240)}`,
    status: response.status,
    kind: 'server',
    actionHint: 'Check the backend terminal output for details, then try the request again.',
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
    actionHint: 'Run start.cmd from the project root to start the local backend at http://127.0.0.1:8000, then click Retry.',
    details: [rawMessage],
  });
}

export async function checkApiHealth(signal?: AbortSignal): Promise<HealthResponse> {
  try {
    const response = await fetch('/api/health', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal,
    });
    if (!response.ok) {
      throw await parseErrorResponse(response);
    }
    return (await response.json()) as HealthResponse;
  } catch (err) {
    throw toOfflineError(err);
  }
}

export async function requestStudyPlan(payload: PlanRequest, signal?: AbortSignal): Promise<PlanResponse> {
  try {
    const response = await fetch('/api/plan', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal,
    });
    if (!response.ok) {
      throw await parseErrorResponse(response, payload.topics);
    }
    return (await response.json()) as PlanResponse;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw toOfflineError(err);
  }
}

export async function extractPdfPages(fileBytes: ArrayBuffer | Uint8Array, signal?: AbortSignal): Promise<PdfPage[]> {
  try {
    const bodyBytes =
      fileBytes instanceof Uint8Array
        ? fileBytes.slice().buffer
        : fileBytes.slice(0);
    const response = await fetch('/api/pages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/pdf',
        Accept: 'application/json',
      },
      body: bodyBytes,
      signal,
    });
    if (!response.ok) {
      throw await parseErrorResponse(response);
    }
    return (await response.json()) as PdfPage[];
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw toOfflineError(err);
  }
}
