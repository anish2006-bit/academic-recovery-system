import { PdfPage } from '../types/api';

export interface TextSegment {
  text: string;
  isMatch: boolean;
}

export function isPageEmpty(page: PdfPage): boolean {
  return page.text.trim().length === 0;
}

export function countQueryMatches(text: string, query: string): number {
  const needle = query.trim().toLowerCase();
  if (!needle) return 0;
  const haystack = text.toLowerCase();
  let count = 0;
  let index = 0;
  while ((index = haystack.indexOf(needle, index)) !== -1) {
    count += 1;
    index += needle.length;
  }
  return count;
}

export function splitHighlightSegments(text: string, query: string): TextSegment[] {
  const trimmed = query.trim();
  if (!trimmed) {
    return [{ text, isMatch: false }];
  }
  const needle = trimmed.toLowerCase();
  const haystack = text.toLowerCase();
  const segments: TextSegment[] = [];
  let cursor = 0;
  let matchIndex: number;

  while ((matchIndex = haystack.indexOf(needle, cursor)) !== -1) {
    if (matchIndex > cursor) {
      segments.push({ text: text.slice(cursor, matchIndex), isMatch: false });
    }
    segments.push({
      text: text.slice(matchIndex, matchIndex + trimmed.length),
      isMatch: true,
    });
    cursor = matchIndex + trimmed.length;
  }

  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), isMatch: false });
  }

  return segments.length > 0 ? segments : [{ text, isMatch: false }];
}
