import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/prisma', () => ({ prisma: {} }));

const { draftReminderContent, dueDraftReminderKind } = await import('./draftReminders');

const NOW = new Date('2026-03-13T08:30:00Z');
const hoursFromNow = (hours: number) => new Date(NOW.getTime() + hours * 60 * 60 * 1000);

describe('dueDraftReminderKind', () => {
  it.each([
    [30, null],
    [24.01, null],
    [24, 'DAY_BEFORE'],
    [3, 'DAY_BEFORE'],
    [2.01, 'DAY_BEFORE'],
    [2, 'STARTING_SOON'],
    [0.1, 'STARTING_SOON'],
    [0, null],
    [-1, null],
  ] as const)('a draft starting in %s hours is due %s', (hours, kind) => {
    expect(dueDraftReminderKind(hoursFromNow(hours), NOW)).toBe(kind);
  });
});

describe('draftReminderContent', () => {
  const start = new Date('2026-03-14T08:30:00Z');

  it('names the start time in the league time zone', () => {
    expect(draftReminderContent('DAY_BEFORE', start, 'Australia/Melbourne')).toBe(
      'Draft reminder: the draft starts at 7:30 pm AEDT on Saturday 14 March.'
    );
    expect(draftReminderContent('STARTING_SOON', start, 'Australia/Perth')).toBe(
      'Draft reminder: the draft starts in under 2 hours, at 4:30 pm AWST.'
    );
  });

  it('falls back to UTC for a time zone Intl does not know', () => {
    expect(draftReminderContent('STARTING_SOON', start, 'Mars/Olympus')).toBe(
      'Draft reminder: the draft starts in under 2 hours, at 8:30 am UTC.'
    );
  });
});
