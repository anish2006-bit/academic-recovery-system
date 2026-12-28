/**
 * TypeScript contract mirrored exactly from openapi.json (Academic Recovery v0.1.0).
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
  detail: FastApiValidationErrorItem[] | string;
}

/**
 * Editable UI representation of a topic.
 * Stores mastery as a percentage (0–100) for human usability; converted to fraction (0–1) before POST /api/plan.
 */
export interface EditableTopic {
  id: string;
  name: string;
  weight: string;
  masteryPercent: string;
  minutes: string;
  requires: string[];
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

export type ActiveTab = 'planner' | 'pdf' | 'guide';

export type ApiHealthStatus = 'checking' | 'online' | 'offline';
