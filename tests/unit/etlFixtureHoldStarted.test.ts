import { describe, expect, it } from 'vitest';

import { holdStartedMatches, type FixtureMatch } from '../../etl/fixtureIngest';

const NOW = new Date('2026-04-02T09:00:00.000Z');
const BOUNCE = '2026-04-02T08:54:00.000Z';

const listed = (start: string, status: FixtureMatch['status']): FixtureMatch => ({
  match_uid: '2026-R1-SYD-COL',
  season: 2026,
  round_number: 1,
  round: 1,
  home_team: 'Sydney',
  away_team: 'Collingwood',
  venue: 'S.C.G.',
  start_time_utc: start,
  status,
  confirmed_bye_teams: [],
  data_source: 'footywire_fitzroy',
});

const storedAt = (start: string) =>
  new Map([['2026-R1-SYD-COL', { match_uid: '2026-R1-SYD-COL', start_time_utc: start }]]);

describe('holdStartedMatches', () => {
  it('keeps the stored start of a match that has begun when a refresh pushes it back', () => {
    const [held] = holdStartedMatches(
      [listed('2026-04-02T09:24:00.000Z', 'scheduled')],
      storedAt(BOUNCE),
      NOW
    );
    expect(held).toMatchObject({ start_time_utc: BOUNCE, status: 'in_progress' });
  });

  it('keeps a final match final', () => {
    const [held] = holdStartedMatches(
      [listed('2026-04-02T08:58:00.000Z', 'final')],
      storedAt(BOUNCE),
      NOW
    );
    expect(held).toMatchObject({ start_time_utc: BOUNCE, status: 'final' });
  });

  it('takes the listed start when a started match is postponed to another day', () => {
    const replay = listed('2026-04-03T08:54:00.000Z', 'scheduled');
    expect(holdStartedMatches([replay], storedAt(BOUNCE), NOW)).toEqual([replay]);
  });

  it('takes the listed start for a match not yet started, a new match, or an earlier start', () => {
    const later = listed('2026-04-02T10:00:00.000Z', 'scheduled');
    expect(holdStartedMatches([later], storedAt('2026-04-02T09:30:00.000Z'), NOW)).toEqual([later]);
    expect(holdStartedMatches([later], new Map(), NOW)).toEqual([later]);
    const earlier = listed('2026-04-02T08:30:00.000Z', 'in_progress');
    expect(holdStartedMatches([earlier], storedAt(BOUNCE), NOW)).toEqual([earlier]);
  });
});
