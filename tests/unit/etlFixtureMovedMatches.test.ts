import { describe, expect, it, vi } from 'vitest';

import {
  type FixtureMatch,
  type FixtureSourceRow,
  ingestFixtureRows,
  UNLISTED_DATA_SOURCE,
} from '../../etl/fixtureIngest';

const NOW = new Date('2026-05-01T00:00:00.000Z');

type Listing = [round: string, home: string, away: string, start: string];

/** Every club plays twice, because a whole page is one where the clubs' numbers are level. */
const SEASON: Listing[] = [
  ['Round 1', 'Geelong', 'Hawthorn', '2026-04-10 19:30'],
  ['Round 1', 'Carlton', 'Richmond', '2026-04-11 19:30'],
  ['Round 11', 'Sydney', 'Collingwood', '2026-06-04 19:30'],
  ['Round 11', 'Carlton', 'Melbourne', '2026-06-05 19:30'],
  ['Round 14', 'Geelong', 'Richmond', '2026-06-26 19:30'],
  ['Round 14', 'Hawthorn', 'Melbourne', '2026-06-25 19:30'],
  ['Round 24', 'Sydney', 'Collingwood', '2026-08-28 19:30'],
];

const rows = (listings: readonly Listing[], completed: number): FixtureSourceRow[] =>
  listings.map(([round_label, home_team, away_team, local_start], index) => ({
    season: 2026,
    season_game: index + 1,
    round_label,
    home_team,
    away_team,
    venue: 'M.C.G.',
    local_start,
    completed_match_count: completed,
  }));

/** Runs refreshes against one stored fixture, as etl/fixtureStore.ts keeps it. */
function store() {
  const stored = new Map<string, Record<string, unknown>>();
  const refresh = (
    listings: readonly Listing[],
    options: { completed?: number; round?: number } = {}
  ) =>
    ingestFixtureRows(rows(listings, options.completed ?? 1), {
      now: NOW,
      round: options.round,
      readStored: async () => new Map(stored),
      write: async (matches: FixtureMatch[]) => {
        for (const match of matches) stored.set(match.match_uid, { ...match });
      },
    });
  const unlisted = () =>
    [...stored.values()]
      .filter((match) => match.data_source === UNLISTED_DATA_SOURCE)
      .map((match) => match.match_uid);
  return { stored, refresh, unlisted };
}

const without = (uidRound: string, home: string) =>
  SEASON.filter(([round, club]) => !(round === uidRound && club === home));
const MOVED: Listing = ['Round 24', 'Carlton', 'Melbourne', '2026-08-29 19:30'];
const MOVED_SEASON = [...without('Round 11', 'Carlton'), MOVED];

describe('a match the fixture now lists in another round', () => {
  it('marks the row it leaves behind, once, and keeps the row', async () => {
    const { stored, refresh, unlisted } = store();
    await refresh(SEASON);
    const before = stored.get('2026-R11-CAR-MEL');
    await refresh(MOVED_SEASON);
    expect(unlisted()).toEqual(['2026-R11-CAR-MEL']);
    expect(stored.get('2026-R11-CAR-MEL')).toEqual({
      ...before,
      data_source: UNLISTED_DATA_SOURCE,
    });
    expect(await refresh(MOVED_SEASON)).toMatchObject({ written: 0 });
  });

  it('takes the first row back when the match returns to its round', async () => {
    const { refresh, unlisted } = store();
    await refresh(SEASON);
    await refresh(MOVED_SEASON);
    await refresh(SEASON);
    expect(unlisted()).toEqual(['2026-R24-CAR-MEL']);
  });

  it('marks the old row of a home and away swap', async () => {
    const { refresh, unlisted } = store();
    await refresh(SEASON);
    await refresh([
      ...without('Round 11', 'Carlton'),
      ['Round 11', 'Melbourne', 'Carlton', '2026-06-05 19:30'],
    ]);
    expect(unlisted()).toEqual(['2026-R11-CAR-MEL']);
  });

  it('marks nothing on a short or empty page', async () => {
    const { refresh, unlisted } = store();
    await refresh(SEASON);
    await expect(refresh([])).rejects.toThrow('no fixture rows');
    await refresh(SEASON.slice(0, 1));
    // The two clubs' other meeting is still listed, but it was always there.
    await refresh(without('Round 11', 'Sydney'));
    // One match moved, and the page has also lost a match it cannot account for.
    await refresh(MOVED_SEASON.filter(([, home]) => home !== 'Sydney'));
    expect(unlisted()).toEqual([]);
  });

  it('marks nothing when the page swaps one meeting of two clubs and has lost the other', async () => {
    const { refresh, unlisted } = store();
    await refresh(SEASON);
    await refresh([
      ...SEASON.filter(([, home]) => home !== 'Sydney'),
      ['Round 11', 'Collingwood', 'Sydney', '2026-06-04 19:30'],
    ]);
    expect(unlisted()).toEqual([]);
  });

  it('still marks the old row when the page that first showed the move was short', async () => {
    const { stored, refresh, unlisted } = store();
    await refresh(SEASON);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await refresh(MOVED_SEASON.filter(([, home]) => home !== 'Sydney'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('2026-R11-CAR-MEL'));
    warn.mockRestore();
    expect(stored.has('2026-R24-CAR-MEL')).toBe(true);
    expect(unlisted()).toEqual([]);
    await refresh(MOVED_SEASON);
    expect(unlisted()).toEqual(['2026-R11-CAR-MEL']);
  });

  it('marks nothing on a page cut off part way through a round', async () => {
    const { refresh, unlisted } = store();
    const round = (home: string, away: string): Listing => [
      'Round 12',
      home,
      away,
      '2026-06-12 19:30',
    ];
    await refresh([round('Geelong', 'Hawthorn'), round('Carlton', 'Melbourne')], { completed: 0 });
    await refresh([round('Geelong', 'Hawthorn')], { completed: 0 });
    expect(unlisted()).toEqual([]);
  });

  it('marks nothing when a pair loses more meetings than the page newly lists', async () => {
    const { refresh, unlisted } = store();
    await refresh(SEASON);
    await refresh([
      ...SEASON.filter(([, home]) => home !== 'Sydney'),
      ['Round 13', 'Sydney', 'Collingwood', '2026-06-20 19:30'],
    ]);
    expect(unlisted()).toEqual([]);
  });

  it('marks nothing for a finals rematch of the same two clubs', async () => {
    const { refresh, unlisted } = store();
    await refresh(SEASON);
    await refresh([
      ...without('Round 11', 'Carlton'),
      ['Qualifying Final', 'Carlton', 'Melbourne', '2026-09-04 19:30'],
    ]);
    expect(unlisted()).toEqual([]);
  });

  it('never marks a match that has started or finished', async () => {
    const { stored, refresh, unlisted } = store();
    await refresh(SEASON);
    expect(stored.get('2026-R1-GEE-HAW')?.status).toBe('final');
    expect(stored.get('2026-R1-CAR-RIC')?.status).toBe('in_progress');
    await refresh(
      [
        ...SEASON.slice(2),
        ['Round 15', 'Geelong', 'Hawthorn', '2026-07-03 19:30'],
        ['Round 15', 'Carlton', 'Richmond', '2026-07-04 19:30'],
      ],
      { completed: 0 }
    );
    expect(stored.size).toBe(SEASON.length + 2);
    expect(unlisted()).toEqual([]);
  });

  it('marks nothing when only one round is refreshed', async () => {
    const { refresh, unlisted } = store();
    await refresh(SEASON);
    await refresh(MOVED_SEASON, { round: 24 });
    expect(unlisted()).toEqual([]);
    // The new row is stored by now; the next whole page still marks the one it replaced.
    await refresh(MOVED_SEASON);
    expect(unlisted()).toEqual(['2026-R11-CAR-MEL']);
  });
});
