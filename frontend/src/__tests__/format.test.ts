import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  formatMinuteWindow,
  percentToFraction,
  roundUpToBlock,
} from '../lib/format';

describe('format helpers', () => {
  it('converts mastery percentages to clamped fractions', () => {
    expect(percentToFraction(0)).toBe(0);
    expect(percentToFraction(55)).toBe(0.55);
    expect(percentToFraction(80)).toBe(0.8);
    expect(percentToFraction(100)).toBe(1);
    expect(percentToFraction(150)).toBe(1);
    expect(percentToFraction(-10)).toBe(0);
  });

  it('rounds planned minutes up to the nearest 15-minute block', () => {
    expect(roundUpToBlock(0)).toBe(0);
    expect(roundUpToBlock(15)).toBe(15);
    expect(roundUpToBlock(16)).toBe(30);
    expect(roundUpToBlock(45)).toBe(45);
    expect(roundUpToBlock(50)).toBe(60);
  });

  it('formats durations and minute windows cleanly', () => {
    expect(formatDuration(45)).toBe('45 min');
    expect(formatDuration(60)).toBe('1h');
    expect(formatDuration(185)).toBe('3h 5m');
    expect(formatMinuteWindow(15, 15)).toBe('15–30 min');
  });
});
