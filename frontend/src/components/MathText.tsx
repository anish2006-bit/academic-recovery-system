import katex from 'katex';
import { useMemo } from 'react';
import { splitMathSegments } from '../lib/math';

interface MathTextProps {
  text: string;
  className?: string;
}

/**
 * Renders prose as escaped React text nodes while passing explicit LaTeX
 * delimiters ($...$, $$...$$, \(...\), \[...\]) through KaTeX with
 * trust: false so model output cannot inject HTML or active links.
 * Do not use this to present raw OCR output as verified equations.
 */
export function MathText({ text, className }: MathTextProps) {
  const segments = useMemo(() => splitMathSegments(text), [text]);

  return (
    <span className={className}>
      {segments.map((seg, index) => {
        if (seg.kind === 'text') {
          return <span key={index}>{seg.value}</span>;
        }

        let html = '';
        let failed = false;
        try {
          html = katex.renderToString(seg.value, {
            displayMode: seg.kind === 'display',
            trust: false,
            throwOnError: false,
            strict: 'ignore',
            output: 'htmlAndMathml',
          });
        } catch {
          failed = true;
        }

        if (failed || !html) {
          return (
            <code key={index} className="rounded bg-subtle px-1 py-0.5 font-mono text-[0.92em]">
              {seg.kind === 'display' ? `$$${seg.value}$$` : `$${seg.value}$`}
            </code>
          );
        }

        if (seg.kind === 'display') {
          return (
            <span
              key={index}
              className="my-2 block overflow-x-auto py-1"
              // KaTeX runs with trust: false and strictly parses LaTeX into math markup
              dangerouslySetInnerHTML={{ __html: html }}
            />
          );
        }

        return (
          <span
            key={index}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      })}
    </span>
  );
}
