export const BLOCK_MINUTES = 15;
export const MASTERY_THRESHOLD_PERCENT = 80;
export const MASTERY_THRESHOLD_FRACTION = 0.8;
export const MAX_PDF_BYTES = 100_000_000;
export const MAX_PDF_PAGES = 500;

/**
 * Converts a mastery percentage (0–100) to the fraction (0–1) required by POST /api/plan.
 * Clamps and rounds to 4 decimal places to avoid floating-point noise like 0.5500000000000001.
 */
export function percentToFraction(percent: number): number {
  const clamped = Math.min(100, Math.max(0, percent));
  return Math.round((clamped / 100) * 10000) / 10000;
}

/**
 * Converts a mastery fraction (0–1) to a clean percentage display string.
 */
export function formatFraction(fraction: number): string {
  return fraction.toFixed(2);
}

/**
 * Rounds planned minutes up to the nearest 15-minute study block, matching backend prerequisite clearance.
 */
export function roundUpToBlock(minutes: number): number {
  if (minutes <= 0) return 0;
  return Math.ceil(minutes / BLOCK_MINUTES) * BLOCK_MINUTES;
}

/**
 * Formats a minute duration cleanly (e.g., 45 min, 1h 30m, 2h, 0 min).
 */
export function formatDuration(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  if (safe < 60) {
    return `${safe} min`;
  }
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  return mins === 0 ? `${hours}h` : `${hours}h ${mins}m`;
}

/**
 * Formats a minute offset range like "0–15 min" or "15–30 min".
 */
export function formatMinuteWindow(startMinute: number, durationMinutes: number): string {
  return `${startMinute}–${startMinute + durationMinutes} min`;
}

/**
 * Formats a compact clock-like relative offset (e.g. 00:00–00:15 for 0–15 min).
 */
export function formatClockOffset(minute: number): string {
  const safe = Math.max(0, Math.round(minute));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats byte sizes for PDF file validation and display.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1_000_000) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1_000_000).toFixed(2)} MB`;
}

/**
 * Deterministic distinct topic accent colors tuned to our warm-white / navy / teal aesthetic.
 */
export const TOPIC_COLORS = [
  { bg: '#0D7C7B', soft: '#E6F4F3', border: '#99D2CE', text: '#095F5E' }, // Teal
  { bg: '#1E4E79', soft: '#E8F0F8', border: '#A8C4DE', text: '#163A5C' }, // Steel Navy
  { bg: '#B45309', soft: '#FEF3E2', border: '#F2C98A', text: '#92400E' }, // Ochre Amber
  { bg: '#5B4B8A', soft: '#F1EFF8', border: '#C9C1E2', text: '#44366B' }, // Muted Plum
  { bg: '#2F6F4E', soft: '#EAF4EE', border: '#A7D2BC', text: '#215038' }, // Forest Sage
  { bg: '#A23B4A', soft: '#FBECEF', border: '#E4B2BA', text: '#7C2B37' }, // Burgundy Clay
  { bg: '#3E6B89', soft: '#ECF3F7', border: '#B2CADA', text: '#2D5068' }, // Slate Blue
  { bg: '#8C6239', soft: '#F6EFE8', border: '#D9C0A6', text: '#6A4929' }, // Warm Umber
];

export function getTopicColor(index: number) {
  return TOPIC_COLORS[Math.abs(index) % TOPIC_COLORS.length];
}
