import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MathText } from '../components/MathText';
import { splitMathSegments } from './math';

describe('splitMathSegments', () => {
  it('parses display and inline LaTeX delimiters while leaving currency as plain text', () => {
    const segments = splitMathSegments(
      'Cost is $10 and $5. Energy is $E = mc^2$ and \\(p = mv\\). Block: $$W = \\int F\\,dx$$',
    );
    expect(segments.some((s) => s.kind === 'inline' && s.value === 'E = mc^2')).toBe(true);
    expect(segments.some((s) => s.kind === 'inline' && s.value === 'p = mv')).toBe(true);
    expect(segments.some((s) => s.kind === 'display' && s.value === 'W = \\int F\\,dx')).toBe(true);
    expect(segments.some((s) => s.kind === 'text' && s.value.includes('$10 and $5.'))).toBe(true);
  });

  it('handles escaped bracket display math', () => {
    const segments = splitMathSegments('Result \\[a^2 + b^2 = c^2\\] done.');
    expect(segments).toEqual([
      { kind: 'text', value: 'Result ' },
      { kind: 'display', value: 'a^2 + b^2 = c^2' },
      { kind: 'text', value: ' done.' },
    ]);
  });
});

describe('MathText XSS safety', () => {
  it('escapes raw HTML tags in prose and renders KaTeX with trust disabled', () => {
    const { container } = render(
      <MathText text={'<script>alert(1)</script> Energy $E = mc^2$ and $\\href{javascript:alert(1)}{click}$'} />,
    );
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText(/<script>alert\(1\)<\/script>/)).toBeInTheDocument();
    expect(container.querySelector('.katex')).not.toBeNull();
    const badLink = container.querySelector('a[href^="javascript:"]');
    expect(badLink).toBeNull();
  });
});
