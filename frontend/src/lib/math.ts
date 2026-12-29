export interface MathSegment {
  kind: 'text' | 'inline' | 'display';
  value: string;
}

/**
 * Splits prose into literal text segments and LaTeX math expressions.
 * Handles $$...$$, \[...\], \(...\), and conservative inline $...$ while
 * leaving currency amounts such as "$10" or "$5 and $12" as plain text.
 */
export function splitMathSegments(input: string): MathSegment[] {
  if (!input) return [];

  const segments: MathSegment[] = [];
  let cursor = 0;
  let textStart = 0;

  const flushText = (end: number) => {
    if (end > textStart) {
      segments.push({ kind: 'text', value: input.slice(textStart, end) });
    }
  };

  while (cursor < input.length) {
    // Display math: $$...$$
    if (input[cursor] === '$' && input[cursor + 1] === '$') {
      const close = input.indexOf('$$', cursor + 2);
      if (close > cursor + 2) {
        flushText(cursor);
        segments.push({ kind: 'display', value: input.slice(cursor + 2, close).trim() });
        cursor = close + 2;
        textStart = cursor;
        continue;
      }
      cursor += 2;
      continue;
    }

    // Escaped delimiters: \[...\] and \(...\)
    if (input[cursor] === '\\' && (input[cursor + 1] === '[' || input[cursor + 1] === '(')) {
      const isDisplay = input[cursor + 1] === '[';
      const closeToken = isDisplay ? '\\]' : '\\)';
      const close = input.indexOf(closeToken, cursor + 2);
      if (close > cursor + 2) {
        const expr = input.slice(cursor + 2, close).trim();
        if (expr) {
          flushText(cursor);
          segments.push({ kind: isDisplay ? 'display' : 'inline', value: expr });
          cursor = close + 2;
          textStart = cursor;
          continue;
        }
      }
      cursor += 2;
      continue;
    }

    // Conservative inline math: $...$
    if (input[cursor] === '$') {
      const prev = cursor > 0 ? input[cursor - 1] : '';
      const next = input[cursor + 1] ?? '';
      const escaped = prev === '\\';
      const looksLikeOpening =
        !escaped &&
        next !== '' &&
        !/\s/.test(next) &&
        next !== '$' &&
        !/[A-Za-z0-9]/.test(prev);

      if (looksLikeOpening) {
        let search = cursor + 1;
        let close = -1;
        while (search < input.length) {
          const ch = input[search];
          if (ch === '\n' || ch === '\r') break;
          if (ch === '$' && input[search - 1] !== '\\') {
            close = search;
            break;
          }
          search += 1;
        }

        if (close > cursor + 1) {
          const expr = input.slice(cursor + 1, close);
          const after = input[close + 1] ?? '';
          const endsWithSpace = /\s$/.test(expr);
          const looksLikeCurrency = /^\d[\d.,]*$/.test(expr.trim()) && (!after || /[\s.,;:!?)}\]]/.test(after));
          const followedByDigit = /\d/.test(after);
          if (!endsWithSpace && !looksLikeCurrency && !followedByDigit) {
            flushText(cursor);
            segments.push({ kind: 'inline', value: expr.trim() });
            cursor = close + 1;
            textStart = cursor;
            continue;
          }
        }
      }
    }

    cursor += 1;
  }

  flushText(input.length);
  return segments;
}
