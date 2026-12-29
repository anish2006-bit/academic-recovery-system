import { AlertCircle, ChevronDown, ChevronUp, RefreshCw, Terminal, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { ApiError } from '../lib/api';

interface ErrorAlertProps {
  error: ApiError | string;
  title?: string;
  onRetry?: () => void;
  onDismiss?: () => void;
}

export function ErrorAlert({ error, title, onRetry, onDismiss }: ErrorAlertProps) {
  const [showRaw, setShowRaw] = useState(false);

  const isApiError = error instanceof ApiError;
  const isOffline = isApiError && error.kind === 'offline';
  const heading =
    title ||
    (isOffline
      ? 'Backend API is Offline'
      : isApiError && error.kind === 'unauthorized'
        ? 'Sign In Required (HTTP 401)'
        : isApiError && error.kind === 'forbidden'
          ? 'Access Forbidden (HTTP 403)'
          : isApiError && error.kind === 'rate_limited'
          ? 'Too Many Attempts (HTTP 429)'
          : isApiError && error.kind === 'timeout'
            ? 'Local Processing Timed Out (HTTP 504)'
            : isApiError && error.kind === 'validation'
              ? 'Request Validation Error (HTTP 422)'
              : isApiError && error.kind === 'conflict'
                ? 'Schedule State Conflict (HTTP 409)'
                : isApiError && error.kind === 'unavailable'
                  ? 'Optional Service Unavailable (HTTP 503)'
                  : isApiError && error.kind === 'not_found'
                    ? 'Resource Not Found (HTTP 404)'
                    : isApiError && error.kind === 'payload'
                      ? 'File Too Large (HTTP 413)'
                      : 'Unable to Complete Request');

  const message = isApiError ? error.message : error;
  const actionHint = isApiError ? error.actionHint : 'Review the message below and try again.';
  const details = isApiError ? error.details : [];
  const hasMultipleDetails = details.length > 1;

  return (
    <div
      role="alert"
      aria-live="assertive"
      className={`animate-fade-in rounded-xl border p-4 shadow-xs ${
        isOffline
          ? 'border-amber-border bg-amber-soft/75 text-amber-text'
          : 'border-crimson-border bg-crimson-soft/70 text-crimson-text'
      }`}
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 shrink-0">
          {isOffline ? (
            <WifiOff className="h-5 w-5" aria-hidden="true" />
          ) : (
            <AlertCircle className="h-5 w-5" aria-hidden="true" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm font-semibold">{heading}</h3>
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                className="rounded-md p-0.5 opacity-70 transition-opacity hover:opacity-100"
                aria-label="Dismiss error"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <p className="text-sm font-medium leading-snug">{message}</p>

          {hasMultipleDetails && (
            <ul className="list-disc space-y-0.5 pl-5 text-xs leading-relaxed">
              {details.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          )}

          <p className="text-xs opacity-90 leading-relaxed">
            <span className="font-semibold">What to do:</span> {actionHint}
          </p>

          {isOffline && (
            <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-lg border border-amber-border/80 bg-surface/80 px-3 py-1.5 font-mono text-[11px] text-navy">
              <Terminal className="h-3.5 w-3.5 text-amber-text shrink-0" aria-hidden="true" />
              <span>.venv\advanced\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8002</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  isOffline
                    ? 'bg-navy text-canvas hover:bg-navy-soft'
                    : 'bg-crimson-text text-canvas hover:opacity-90'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                Retry Request
              </button>
            )}

            {isApiError && error.rawBody !== undefined && error.rawBody !== null && error.rawBody !== '' && (
              <button
                type="button"
                onClick={() => setShowRaw((prev) => !prev)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium underline-offset-2 hover:underline"
              >
                {showRaw ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {showRaw ? 'Hide technical detail' : 'Show technical detail'}
              </button>
            )}
          </div>

          {showRaw && isApiError && (
            <pre className="mt-2 max-h-40 overflow-auto rounded-lg border border-border-subtle bg-surface p-2.5 font-mono text-[11px] text-navy thin-scroll">
              {typeof error.rawBody === 'string'
                ? error.rawBody
                : JSON.stringify(error.rawBody, null, 2)}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
