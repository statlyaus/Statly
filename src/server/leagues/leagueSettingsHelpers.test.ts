import { describe, expect, it } from 'vitest';

import {
  normalizeDraftType,
  normalizeTradeReview,
  parseOptionalDate,
  parseTradeSettingsUpdate,
} from './leagueSettingsHelpers';

describe('leagueSettingsHelpers', () => {
  it('validates trade numeric bounds, review mode, and deadlines', () => {
    expect(
      parseTradeSettingsUpdate({
        tradeLimit: '10',
        offerExpiryHours: 48,
        reviewHours: 24,
        vetoThreshold: 4,
        tradeReview: 'VETO',
        tradeDeadline: '2026-07-01T12:00:00.000Z',
      })
    ).toEqual({
      ok: true,
      data: {
        tradeLimit: 10,
        offerExpiryHours: 48,
        reviewHours: 24,
        vetoThreshold: 4,
        tradeReview: 'veto',
        tradeDeadline: new Date('2026-07-01T12:00:00.000Z'),
      },
    });

    expect(parseTradeSettingsUpdate({ tradeLimit: 101 })).toEqual({
      ok: false,
      error: 'Trade limit must be between 0 and 100',
    });
    expect(parseTradeSettingsUpdate({ offerExpiryHours: 1.5 })).toEqual({
      ok: false,
      error: 'Trade offer expiry must be between 1 and 336 hours',
    });
    expect(parseTradeSettingsUpdate({ tradeReview: 'commissioner' })).toEqual({
      ok: false,
      error: 'Trade review must be none, admin, or veto',
    });
    expect(parseTradeSettingsUpdate({ tradeDeadline: 'not-a-date' })).toEqual({
      ok: false,
      error: 'Invalid trade deadline',
    });
    expect(parseTradeSettingsUpdate({ tradeDeadline: '' })).toEqual({
      ok: true,
      data: { tradeDeadline: null },
    });
  });

  it('normalizes draft type, trade review, and optional dates safely', () => {
    expect(normalizeDraftType('linear', 'SNAKE')).toBe('LINEAR');
    expect(normalizeDraftType('other', 'SNAKE')).toBe('SNAKE');
    expect(normalizeTradeReview('ADMIN')).toBe('admin');
    expect(normalizeTradeReview('unknown')).toBe('none');
    expect(parseOptionalDate(undefined)).toBeUndefined();
    expect(parseOptionalDate('   ')).toBeNull();
  });
});
