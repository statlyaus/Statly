import { describe, expect, it } from 'vitest';

import {
  computeActiveRemainingSeconds,
  computePickDeadlineWithQuietHours,
  formatHourLabel,
  formatOvernightPauseWindow,
  isTimeInQuietHours,
  normalizeOvernightPauseWindow,
  validateOvernightPauseInput,
} from './draftQuietHours';

describe('draftQuietHours', () => {
  it('validates and formats overnight quiet-hour windows', () => {
    expect(validateOvernightPauseInput(null, null)).toEqual({ ok: true, value: null });
    expect(validateOvernightPauseInput(22, 7)).toEqual({
      ok: true,
      value: { startHour: 22, endHour: 7 },
    });
    expect(validateOvernightPauseInput(22, null).ok).toBe(false);
    expect(validateOvernightPauseInput(22, 22).ok).toBe(false);
    expect(validateOvernightPauseInput(24, 7).ok).toBe(false);
    expect(validateOvernightPauseInput('22.5', '7').ok).toBe(false);
    expect(validateOvernightPauseInput('22abc', '7').ok).toBe(false);
    expect(normalizeOvernightPauseWindow(22, 7)).toEqual({ startHour: 22, endHour: 7 });
    expect(normalizeOvernightPauseWindow(7, 7)).toBeNull();
    expect(formatHourLabel(0)).toBe('12:00 am');
    expect(formatHourLabel(12)).toBe('12:00 pm');
    expect(formatOvernightPauseWindow({ startHour: 22, endHour: 7 })).toBe('10:00 pm – 7:00 am');
  });

  it('skips overnight quiet hours when computing a slow-draft pick deadline', () => {
    // Australia/Melbourne in June is AEST (UTC+10).
    // 2026-06-15 21:00 AEST = 2026-06-15T11:00:00.000Z.
    const startedAt = new Date('2026-06-15T11:00:00.000Z');
    const window = { startHour: 22, endHour: 7 };

    // 4-hour pick: 1h active (21:00-22:00), 9h quiet (22:00-07:00), 3h active (07:00-10:00)
    // Expected deadline: 2026-06-16 10:00 AEST = 2026-06-16T00:00:00.000Z.
    const deadline = computePickDeadlineWithQuietHours(
      startedAt,
      4 * 3_600,
      'Australia/Melbourne',
      window
    );
    expect(deadline.toISOString()).toBe('2026-06-16T00:00:00.000Z');

    // Starts right inside quiet hours (23:30 AEST = 13:30 UTC): waits until 07:00 AEST then adds 2h -> 09:00 AEST (23:00 UTC)
    const lateStart = new Date('2026-06-15T13:30:00.000Z');
    expect(isTimeInQuietHours(lateStart, 'Australia/Melbourne', window)).toBe(true);
    const lateDeadline = computePickDeadlineWithQuietHours(
      lateStart,
      2 * 3_600,
      'Australia/Melbourne',
      window
    );
    expect(lateDeadline.toISOString()).toBe('2026-06-15T23:00:00.000Z');
  });

  it('handles half-hour time zones (Australia/Adelaide) and same-day quiet windows', () => {
    // Australia/Adelaide in June is ACST (UTC+9:30).
    // 2026-06-15 00:30 ACST = 2026-06-14T15:00:00.000Z.
    const startedAt = new Date('2026-06-14T15:00:00.000Z');
    const window = { startHour: 1, endHour: 6 };

    // 1-hour pick: 30m active (00:30-01:00), 5h quiet (01:00-06:00), 30m active (06:00-06:30 ACST = 21:00 UTC)
    const deadline = computePickDeadlineWithQuietHours(
      startedAt,
      3_600,
      'Australia/Adelaide',
      window
    );
    expect(deadline.toISOString()).toBe('2026-06-14T21:00:00.000Z');
  });

  it('round-trips active remaining seconds cleanly across pause and resume', () => {
    const window = { startHour: 22, endHour: 7 };
    const startedAt = new Date('2026-06-15T11:00:00.000Z'); // 21:00 AEST
    const deadline = computePickDeadlineWithQuietHours(
      startedAt,
      4 * 3_600,
      'Australia/Melbourne',
      window
    );

    // Pause at 21:30 AEST (11:30 UTC): 3.5h active remaining (NOT 12.5 wall-clock hours).
    const pausedAt = new Date('2026-06-15T11:30:00.000Z');
    const activeRemaining = computeActiveRemainingSeconds(
      pausedAt,
      deadline,
      'Australia/Melbourne',
      window
    );
    expect(activeRemaining).toBe(3.5 * 3_600);

    // Resume at 23:00 AEST (13:00 UTC): skips until 07:00 AEST + 3.5h -> 10:30 AEST (00:30 UTC).
    const resumedAt = new Date('2026-06-15T13:00:00.000Z');
    const resumedDeadline = computePickDeadlineWithQuietHours(
      resumedAt,
      activeRemaining,
      'Australia/Melbourne',
      window
    );
    expect(resumedDeadline.toISOString()).toBe('2026-06-16T00:30:00.000Z');
  });
});
