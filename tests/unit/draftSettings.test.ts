import { describe, expect, it } from 'vitest';

import {
  DEFAULT_DRAFT_POSITION_LIMITS,
  formatPickClock,
  formatPickDuration,
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
  isSlowDraftPickSeconds,
  isValidPickSeconds,
  MAX_PICK_SECONDS,
  normalizeDraftPickOrderMode,
  normalizeDraftPositionLimits,
  normalizePickSeconds,
} from '../../src/lib/draftSettings';

describe('draftSettings', () => {
  it('allows commissioner pick clocks from 15 seconds up to 24-hour slow drafts', () => {
    expect(isValidPickSeconds(15)).toBe(true);
    expect(isValidPickSeconds(30)).toBe(true);
    expect(isValidPickSeconds(28_800)).toBe(true);
    expect(isValidPickSeconds(MAX_PICK_SECONDS)).toBe(true);
    expect(isValidPickSeconds(MAX_PICK_SECONDS + 1)).toBe(false);
    expect(normalizePickSeconds('15')).toBe(15);
    expect(normalizePickSeconds('86400')).toBe(86_400);
    expect(normalizePickSeconds(14)).toBeUndefined();
    expect(isSlowDraftPickSeconds(600)).toBe(false);
    expect(isSlowDraftPickSeconds(1_800)).toBe(true);
    expect(isSlowDraftPickSeconds(28_800)).toBe(true);
    expect(formatPickDuration(3_600)).toBe('1 hour');
    expect(formatPickDuration(7_190)).toBe('2 hours');
    expect(formatPickDuration(28_800)).toBe('8 hours');
    expect(formatPickClock(120)).toBe('2 minutes per pick');
    expect(formatPickClock(28_800)).toBe('8 hours per pick (slow draft)');
  });

  it('normalizes order mode, position limits, and roster totals', () => {
    expect(normalizeDraftPickOrderMode('manual')).toBe('manual');
    expect(normalizeDraftPickOrderMode('anything-else')).toBe('random');

    const limits = normalizeDraftPositionLimits({
      DEF: 6,
      MID: 8,
      RUC: 2,
      FWD: 6,
      BENCH: 4,
    });

    expect(getRosterSizeFromPositionLimits(limits)).toBe(22);
    expect(getBenchSizeFromPositionLimits(limits)).toBe(4);
  });

  it('parses persisted JSON metadata safely', () => {
    expect(normalizeDraftPositionLimits('not-json')).toEqual(DEFAULT_DRAFT_POSITION_LIMITS);
  });
});
