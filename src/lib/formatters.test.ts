import { describe, expect, it } from 'vitest';
import { formatSignedZ, ordinal, roundTwoDecimals } from './formatters';

describe('ordinal', () => {
  it('formats standard suffixes and teen exceptions', () => {
    expect(ordinal(1)).toBe('1st');
    expect(ordinal(2)).toBe('2nd');
    expect(ordinal(3)).toBe('3rd');
    expect(ordinal(4)).toBe('4th');
    expect(ordinal(11)).toBe('11th');
    expect(ordinal(12)).toBe('12th');
    expect(ordinal(13)).toBe('13th');
    expect(ordinal(21)).toBe('21st');
    expect(ordinal(22)).toBe('22nd');
    expect(ordinal(23)).toBe('23rd');
    expect(ordinal(111)).toBe('111th');
    expect(ordinal(112)).toBe('112th');
    expect(ordinal(113)).toBe('113th');
  });

  it('handles zero and negative numbers', () => {
    expect(ordinal(0)).toBe('0th');
    expect(ordinal(-1)).toBe('-1st');
    expect(ordinal(-12)).toBe('-12th');
  });
});

describe('roundTwoDecimals', () => {
  it('rounds to two decimals and normalizes negative zero', () => {
    expect(roundTwoDecimals(1.236)).toBe(1.24);
    expect(roundTwoDecimals(-1.234)).toBe(-1.23);
    expect(Object.is(roundTwoDecimals(-0.001), 0)).toBe(true);
  });
});

describe('formatSignedZ', () => {
  it('formats signed Z-scores and handles missing or non-finite values', () => {
    expect(formatSignedZ(1.4)).toBe('+1.40');
    expect(formatSignedZ(-0.556)).toBe('-0.56');
    expect(formatSignedZ(-0.001)).toBe('0.00');
    expect(formatSignedZ(0)).toBe('0.00');
    expect(formatSignedZ(null)).toBe('—');
    expect(formatSignedZ(undefined)).toBe('—');
    expect(formatSignedZ(Number.NaN)).toBe('—');
  });
});
