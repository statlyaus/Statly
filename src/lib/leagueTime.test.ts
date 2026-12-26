import { describe, expect, it } from 'vitest';

import { formatLeagueDayAndTime, formatLeagueTime } from './leagueTime';

// Perth never observes daylight saving, so 09:30 UTC is always 5:30 pm AWST, whatever zone the
// test runner is in (CI runs in UTC, this Mac in Melbourne).
const INSTANT = '2026-10-03T09:30:00.000Z';

describe('formatLeagueTime', () => {
  it('formats an instant in the league timezone with its abbreviation', () => {
    expect(formatLeagueTime(INSTANT, 'Australia/Perth')).toMatch(/^Sat,? 3 Oct,? 5:30\spm AWST$/);
  });

  it('accepts a Date', () => {
    expect(formatLeagueTime(new Date(INSTANT), 'Australia/Perth')).toMatch(/5:30\spm AWST$/);
  });

  it('formats the time of day alone when asked', () => {
    expect(formatLeagueTime(INSTANT, 'Australia/Perth', 'time')).toMatch(/^5:30\spm AWST$/);
  });

  it('falls back to UTC, labelled, for an unknown timezone', () => {
    expect(formatLeagueTime(INSTANT, 'Not/AZone')).toMatch(/9:30\sam UTC$/);
  });
});

describe('formatLeagueDayAndTime', () => {
  it.each([
    ['2027-03-06T11:30:00.000Z', /^Saturday 6 March at 7:30\spm AWST$/],
    ['2027-03-07T04:00:00.000Z', /^Sunday 7 March at midday AWST$/],
    ['2027-03-06T16:00:00.000Z', /^Sunday 7 March at midnight AWST$/],
    ['2027-03-06T16:30:00.000Z', /^Sunday 7 March at 12:30\sam AWST$/],
  ])('writes %s for a sentence', (instant, expected) => {
    expect(formatLeagueDayAndTime(instant, 'Australia/Perth')).toMatch(expected);
  });
});
