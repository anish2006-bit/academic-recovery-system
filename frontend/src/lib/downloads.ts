export interface BinaryDownload {
  blob: Blob;
  filename: string;
  contentType: string;
}

export function extractFilenameFromDisposition(
  header: string | null,
  fallback: string,
): string {
  if (!header) return fallback;
  const utf8Match = header.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return utf8Match[1].trim().replace(/^"|"$/g, '');
    }
  }
  const plainMatch = header.match(/filename="?([^";]+)"?/i);
  if (plainMatch?.[1]) {
    return plainMatch[1].trim();
  }
  return fallback;
}

export function saveBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  } finally {
    // Defer revocation slightly so Safari/Chromium complete reading the blob stream
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export function sanitizeFilenameSegment(value: string, fallback = 'export'): string {
  const cleaned = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || fallback;
}

export function formatSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) {
    return '—';
  }
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function buildYouTubeTimestampUrl(
  videoId: string | null | undefined,
  startSeconds: number | null | undefined,
): string | null {
  if (!videoId || !/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return null;
  const whole =
    startSeconds !== null && startSeconds !== undefined && Number.isFinite(startSeconds)
      ? Math.max(0, Math.floor(startSeconds))
      : 0;
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${whole}s`;
}

/**
 * Formats a Date into a timezone-offset ISO-8601 string (e.g. 2027-03-20T10:00:00+05:30).
 */
export function toOffsetIsoString(date: Date): string {
  const pad = (n: number) => String(Math.abs(Math.floor(n))).padStart(2, '0');
  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const tz = `${sign}${pad(absOffset / 60)}:${pad(absOffset % 60)}`;
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:00${tz}`
  );
}

/**
 * Converts a datetime-local value (YYYY-MM-DDTHH:mm) in the browser's local timezone
 * into an offset-aware ISO-8601 string suitable for /agenda and /calendar.ics.
 */
export function localInputToOffsetIso(localValue: string): string | null {
  if (!localValue.trim()) return null;
  const parsed = new Date(localValue);
  if (Number.isNaN(parsed.getTime())) return null;
  return toOffsetIsoString(parsed);
}

export function offsetIsoToLocalInput(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}` +
    `T${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`
  );
}

export function getDefaultPlanStartIso(): string {
  const next = new Date();
  next.setSeconds(0, 0);
  next.setMinutes(0);
  next.setHours(next.getHours() + 1);
  return toOffsetIsoString(next);
}

export function getBrowserTimezoneLabel(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local time';
  } catch {
    return 'Local time';
  }
}
