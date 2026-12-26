import { describe, expect, it } from 'vitest';

import type { TippingFixtureRow } from './fixture';
import {
  clubConflict,
  clubsLeft,
  countedRounds,
  gauntletSeason,
  playGauntlet,
  roundInPlay,
  type StoredGauntletPick,
} from './gauntletRules';
import type { TippingResult } from './scoring';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BASE = Date.parse('2026-03-12T08:30:00Z');

/** Nine matches a round, home club first: ADE v BRI, CAR v COL, ESS v FRE and so on. */
const PAIRS = [
  ['ADE', 'BRI'],
  ['CAR', 'COL'],
  ['ESS', 'FRE'],
  ['GCS', 'GEE'],
  ['GWS', 'HAW'],
  ['MEL', 'NTH'],
  ['POR', 'RIC'],
  ['STK', 'SYD'],
  ['WBD', 'WCE'],
] as const;
const CLUBS = PAIRS.flat();
type Pair = readonly [string, string];

/** Rounds are a week apart and matches three hours apart. */
const startOf = (round: number, match = 0) => BASE + (round - 1) * 7 * DAY + match * 3 * HOUR;
const after = (round: number) => new Date(startOf(round) + 3 * DAY);

function round(
  number: number,
  options: { pairs?: readonly Pair[]; starts?: Record<string, number> } = {}
): TippingFixtureRow[] {
  return (options.pairs ?? PAIRS)
    .map(([home, away], index) => ({
      matchUid: `2026-R${number}-${home}-${away}`,
      season: 2026,
      round: number,
      homeTeam: home,
      awayTeam: away,
      venue: 'M.C.G.',
      startTimeUtc: new Date(options.starts?.[home] ?? startOf(number, index)),
      status: 'scheduled' as const,
      lastUpdatedAt: new Date(BASE),
    }))
    .sort((a, b) => a.startTimeUtc.getTime() - b.startTimeUtc.getTime());
}
const rounds = (from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => round(from + index)).flat();

function result(
  number: number,
  home: string,
  away: string,
  score: readonly [number, number] | 'abandoned'
): TippingResult {
  return {
    matchUid: `2026-R${number}-${home}-${away}`,
    homeClub: home,
    awayClub: away,
    homePoints: score === 'abandoned' ? null : score[0],
    awayPoints: score === 'abandoned' ? null : score[1],
    status: score === 'abandoned' ? 'ABANDONED' : 'FINAL',
  };
}
/** Every home club wins by 10, except the matches given (keyed by home club). */
function homeWins(
  number: number,
  changed: Record<string, readonly [number, number] | 'abandoned' | null> = {}
): TippingResult[] {
  return PAIRS.flatMap(([home, away]) => {
    const score = home in changed ? changed[home] : ([80, 70] as const);
    return score ? [result(number, home, away, score)] : [];
  });
}

/** One club a round from Round 1; null for no pick. */
function picks(...clubs: (string | null)[]): StoredGauntletPick[] {
  return clubs.flatMap((club, index) => {
    if (club === null) return [];
    const [home, away] = PAIRS.find((pair) => (pair as readonly string[]).includes(club))!;
    return [{ round: index + 1, matchUid: `2026-R${index + 1}-${home}-${away}`, pickedClub: club }];
  });
}

function play(input: {
  fixture?: TippingFixtureRow[];
  results?: TippingResult[];
  now: Date;
  players: Record<string, StoredGauntletPick[]>;
}) {
  const season = gauntletSeason(input.fixture ?? rounds(1, 4), input.results ?? [], input.now);
  const pool = playGauntlet(
    season,
    Object.entries(input.players).map(([userId, stored]) => ({ userId, picks: stored }))
  );
  const player = (userId: string) => pool.players.find((row) => row.userId === userId)!;
  const outcomes = (userId: string) => player(userId).history.map((entry) => entry.outcome);
  return { season, pool, player, outcomes };
}

describe('counted rounds', () => {
  it('leaves out the Opening Round and finals, and keeps bye rounds', () => {
    const fixture = [
      ...round(0, { pairs: PAIRS.slice(0, 4) }),
      ...round(1),
      ...round(2, { pairs: PAIRS.slice(0, 7) }),
      ...round(3),
      ...round(4, { pairs: PAIRS.slice(0, 6) }),
      ...round(5, { pairs: PAIRS.slice(0, 2) }),
      ...round(6, { pairs: PAIRS.slice(0, 2) }),
      ...round(7, { pairs: PAIRS.slice(0, 1) }),
    ];
    expect(countedRounds(fixture)).toEqual([1, 2, 3]);
  });

  it('keeps a small round that has full rounds after it', () => {
    expect(
      countedRounds([...round(1), ...round(2, { pairs: PAIRS.slice(0, 3) }), ...round(3)])
    ).toEqual([1, 2, 3]);
  });

  it('has none before the fixture is loaded', () => {
    expect(countedRounds([])).toEqual([]);
  });

  it('does not enter a player, or use a club, on a pick outside them', () => {
    const opening = { round: 0, matchUid: '2026-R0-ADE-BRI', pickedClub: 'ADE' };
    const fixture = [...round(0, { pairs: PAIRS.slice(0, 4) }), ...rounds(1, 4)];
    const { season, pool, player } = play({
      fixture,
      now: new Date(startOf(1) - DAY),
      players: { opener: [opening], entrant: [opening, ...picks('CAR')] },
    });
    expect(pool.players.map((row) => row.userId)).toEqual(['entrant']);
    expect(player('entrant').history[0]).toMatchObject({ round: 1, club: 'CAR' });
    expect(clubConflict(season, [opening, ...picks('CAR')], 2, 'ADE')).toBeNull();
  });
});

describe('how a round went', () => {
  it('wins, draws and loses, adding only winning margins', () => {
    const { player, outcomes } = play({
      now: after(3),
      results: [
        ...homeWins(1, { ADE: [100, 71] }),
        ...homeWins(2, { CAR: [80, 80] }),
        ...homeWins(3, { ESS: [60, 77] }),
      ],
      players: { a: picks('ADE', 'CAR', 'ESS'), b: picks('CAR', 'ADE', 'MEL') },
    });
    expect(outcomes('a')).toEqual(['won', 'drew', 'lost']);
    expect(player('a')).toMatchObject({ margin: 29, outRound: 3, roundsSurvived: 2 });
    expect(player('a').history.map((entry) => entry.margin)).toEqual([29, 0, 17]);
    expect(player('b')).toMatchObject({ margin: 30, outRound: null });
  });

  it('is open before the match, pending without a result, and none with no pick', () => {
    const { outcomes, player } = play({
      now: new Date(startOf(1, 1) + HOUR),
      players: { a: picks('ADE'), b: picks('WBD') },
    });
    expect(outcomes('a').slice(0, 2)).toEqual(['pending', 'none']);
    expect(outcomes('b')[0]).toBe('open');
    expect(player('a').roundsSurvived).toBe(0);
  });

  it('knocks out a player with no pick once the last match they could use has started', () => {
    const results = homeWins(1);
    const fields = { results, players: { a: picks('WBD'), b: picks('ADE', 'ADE') } };
    const lastStart = startOf(2, 8);
    // The last match is WBD v WCE; Western Bulldogs are used but West Coast are not.
    expect(play({ ...fields, now: new Date(lastStart - 1) }).outcomes('a')[1]).toBe('none');
    const late = play({ ...fields, now: new Date(lastStart) });
    expect(late.outcomes('a')).toEqual(['won', 'missed']);
    expect(late.player('a').outRound).toBe(2);
  });

  it('takes the pick deadline from clubs used in earlier rounds, never from picks made ahead', () => {
    const fixture = [
      ...round(1),
      ...round(2, {
        pairs: [
          ['CAR', 'COL'],
          ['WBD', 'WCE'],
        ],
      }),
      ...rounds(3, 4),
    ];
    const now = new Date(startOf(2) - HOUR);
    const usedAhead = [
      ...picks('WBD'),
      { round: 3, matchUid: '2026-R3-WBD-WCE', pickedClub: 'WCE' },
    ];
    const { player } = play({
      fixture,
      now,
      results: homeWins(1),
      players: { a: usedAhead, b: picks('ADE') },
    });
    expect(player('a').history[1]).toMatchObject({
      outcome: 'none',
      pickBy: new Date(startOf(2, 1)),
    });
  });

  it('keeps a player in when none of the clubs they have left play that round', () => {
    const fixture = [...rounds(1, 2), ...round(3, { pairs: [['ADE', 'BRI']] }), ...round(4)];
    const { player, outcomes } = play({
      fixture,
      now: after(3),
      results: [
        ...homeWins(1),
        ...homeWins(2, { ADE: [70, 80] }),
        result(3, 'ADE', 'BRI', [90, 80]),
      ],
      players: { a: picks('ADE', 'BRI'), b: picks('CAR', 'ESS', 'ADE') },
    });
    expect(outcomes('a').slice(0, 3)).toEqual(['won', 'won', 'idle']);
    expect(player('a')).toMatchObject({ outRound: null, margin: 20, roundsSurvived: 3 });
  });

  it('hands the club back when its match is abandoned, even before it was due to start', () => {
    const { season, outcomes, player } = play({
      now: new Date(startOf(1, 1) + HOUR),
      results: [result(1, 'ADE', 'BRI', 'abandoned'), result(1, 'WBD', 'WCE', 'abandoned')],
      players: { a: picks('ADE'), b: picks('WBD') },
    });
    expect(outcomes('a')[0]).toBe('void');
    expect(outcomes('b')[0]).toBe('void');
    expect(player('a').margin).toBe(0);
    expect(clubConflict(season, picks('ADE'), 2, 'ADE')).toBeNull();
    expect(clubsLeft(season, player('a').history)).toBe(18);
  });

  it('follows the club when home and away swap', () => {
    const swapped = PAIRS.map((pair) =>
      pair[0] === 'ADE' ? (['BRI', 'ADE'] as const) : pair
    ) as Pair[];
    const { player } = play({
      fixture: [...round(1, { pairs: swapped }), ...rounds(2, 4)],
      now: after(1),
      results: [...homeWins(1).slice(1), result(1, 'BRI', 'ADE', [70, 95])],
      players: { a: picks('ADE'), b: picks('CAR') },
    });
    expect(player('a').history[0]).toMatchObject({ outcome: 'won', margin: 25 });
  });

  it('follows the club to a new opponent in the same round', () => {
    const pairs: Pair[] = [['ADE', 'COL'], ['CAR', 'BRI'], ...PAIRS.slice(2)];
    const { player } = play({
      fixture: [...round(1, { pairs }), ...rounds(2, 4)],
      now: after(1),
      results: [result(1, 'ADE', 'COL', [60, 90]), result(1, 'CAR', 'BRI', [90, 60])],
      players: { a: picks('BRI'), b: picks('CAR') },
    });
    expect(player('a').history[0]).toMatchObject({ outcome: 'lost', margin: 30 });
    expect(player('b').history[0]).toMatchObject({ outcome: 'won', margin: 30 });
  });

  it('asks for a new pick when the match leaves the round, and keeps the player in without one', () => {
    const fixture = [
      ...round(1),
      ...round(2, { pairs: PAIRS.slice(1) }),
      ...round(3, { pairs: [...PAIRS, ['ADE', 'CAR']] }),
      ...round(4),
    ];
    const fields = {
      fixture,
      players: { a: picks('CAR', 'ADE'), b: picks('ADE', 'CAR') },
    };
    const early = play({ ...fields, results: homeWins(1), now: new Date(startOf(2, 3)) });
    expect(early.player('a').history[1]).toMatchObject({
      outcome: 'moved',
      pickBy: new Date(startOf(2, 7)),
    });
    expect(early.player('a').roundsSurvived).toBe(1);
    expect(early.pool.leftAfter).toEqual([{ round: 1, left: 2 }]);

    const results = [...homeWins(1), ...homeWins(2).slice(1)];
    const late = play({ ...fields, results, now: after(2) });
    expect(late.player('a')).toMatchObject({ outRound: null, roundsSurvived: 2, margin: 10 });
    expect(late.player('a').history[1]).toMatchObject({ outcome: 'moved', pickBy: null });
    expect(clubConflict(late.season, fields.players.a, 3, 'ADE')).toBeNull();
  });
});

describe('using each club once', () => {
  it('gives every club back after all 18 are used', () => {
    const fixture = rounds(1, 20);
    const season = gauntletSeason(fixture, [], new Date(startOf(1) - DAY));
    const seventeen = picks(...CLUBS.slice(0, 17));
    expect(clubConflict(season, seventeen, 18, CLUBS[0])).toBe(1);
    expect(clubConflict(season, seventeen, 18, CLUBS[17])).toBeNull();
    const eighteen = picks(...CLUBS);
    expect(clubConflict(season, eighteen, 19, CLUBS[0])).toBeNull();
    expect(clubConflict(season, picks(...CLUBS, 'ADE'), 20, 'ADE')).toBe(19);
  });

  it('counts a pick made ahead, and lets a round’s own pick change', () => {
    const season = gauntletSeason(rounds(1, 9), [], new Date(startOf(1) - DAY));
    const stored = [...picks('ADE'), { round: 9, matchUid: '2026-R9-STK-SYD', pickedClub: 'SYD' }];
    expect(clubConflict(season, stored, 2, 'SYD')).toBe(9);
    expect(clubConflict(season, stored, 9, 'SYD')).toBeNull();
    expect(clubConflict(season, stored, 9, 'ADE')).toBe(1);
  });

  it('plays on when a club was somehow used twice', () => {
    const { outcomes, player } = play({
      now: after(2),
      results: [...homeWins(1), ...homeWins(2)],
      players: { a: picks('ADE', 'ADE'), b: picks('CAR', 'ADE') },
    });
    expect(outcomes('a').slice(0, 2)).toEqual(['won', 'won']);
    expect(player('a').outRound).toBeNull();
  });

  it('counts the clubs left through the rounds given', () => {
    const { season, player } = play({
      now: after(1),
      results: homeWins(1),
      players: { a: picks('ADE', 'CAR'), b: picks('CAR') },
    });
    expect(clubsLeft(season, player('a').history.slice(0, 1))).toBe(17);
    expect(clubsLeft(season, player('a').history.slice(0, 2))).toBe(16);
  });
});

describe('deciding the Gauntlet', () => {
  it('is won by the last player in, and nothing after that counts', () => {
    const { pool, player } = play({
      now: after(3),
      results: [...homeWins(1), ...homeWins(2), ...homeWins(3)],
      players: {
        winner: picks('ADE', 'CAR', 'FRE'),
        second: picks('ADE', 'COL', 'ESS'),
        third: picks('BRI'),
      },
    });
    expect(pool.decided).toEqual({
      round: 2,
      how: 'last-in',
      winnerIds: ['winner'],
      contenderIds: ['winner'],
    });
    expect(pool.leftAfter).toEqual([
      { round: 1, left: 2 },
      { round: 2, left: 1 },
    ]);
    // The winner's losing Round 3 pick is ignored.
    expect(player('winner')).toMatchObject({ margin: 20, outRound: null, roundsSurvived: 2 });
    expect(player('winner').history).toHaveLength(2);
  });

  it('goes to the highest margin when everyone left goes out together', () => {
    const { pool } = play({
      now: after(2),
      results: [...homeWins(1, { ADE: [100, 50] }), ...homeWins(2)],
      players: { a: picks('ADE', 'BRI'), b: picks('CAR', 'BRI'), c: picks('BRI') },
    });
    expect(pool.decided).toEqual({
      round: 2,
      how: 'margin',
      winnerIds: ['a'],
      contenderIds: ['a', 'b'],
    });
    expect(pool.leftAfter.at(-1)).toEqual({ round: 2, left: 0 });
  });

  it('shares the win between players level on margin', () => {
    const { pool } = play({
      now: after(2),
      results: [...homeWins(1), ...homeWins(2)],
      players: { a: picks('ADE', 'BRI'), b: picks('CAR', 'COL'), c: picks('BRI') },
    });
    expect(pool.decided).toMatchObject({ how: 'margin', winnerIds: ['a', 'b'] });
  });

  it('counts a missed pick as going out with the rest', () => {
    const { pool } = play({
      now: after(2),
      results: [...homeWins(1, { CAR: [100, 50] }), ...homeWins(2)],
      players: { a: picks('ADE', 'BRI'), b: picks('CAR') },
    });
    expect(pool.decided).toMatchObject({ round: 2, how: 'margin', winnerIds: ['b'] });
  });

  it('goes to the highest margin when several are in after the last round', () => {
    const { pool } = play({
      fixture: rounds(1, 2),
      now: after(2),
      results: [...homeWins(1), ...homeWins(2, { ESS: [120, 60] })],
      players: { a: picks('ADE', 'CAR'), b: picks('ADE', 'ESS'), c: picks('BRI') },
    });
    expect(pool.decided).toEqual({
      round: 2,
      how: 'season-end',
      winnerIds: ['b'],
      contenderIds: ['a', 'b'],
    });
  });

  it('waits while a player who is still in has a pick to be decided', () => {
    const fields = { players: { a: picks('ADE', 'CAR'), b: picks('ADE', 'WCE') } };
    const waiting = play({
      ...fields,
      now: after(2),
      results: [...homeWins(1), ...homeWins(2, { WBD: null })],
    });
    expect(waiting.pool.decided).toBeNull();
    expect(waiting.pool.leftAfter).toEqual([{ round: 1, left: 2 }]);
    const unstarted = play({
      ...fields,
      now: new Date(startOf(2, 7)),
      results: [...homeWins(1), result(2, 'CAR', 'COL', [50, 90])],
    });
    // One is out, but the other's match is still to come: both may yet go out together.
    expect(unstarted.player('a').outRound).toBe(2);
    expect(unstarted.pool.decided).toBeNull();
  });

  it('is decided again when a result is corrected', () => {
    const players = { a: picks('ADE', 'CAR'), b: picks('CAR', 'ESS') };
    const first = play({
      now: after(2),
      results: [...homeWins(1), ...homeWins(2, { ESS: [70, 71] })],
      players,
    });
    expect(first.pool.decided).toMatchObject({ how: 'last-in', winnerIds: ['a'] });
    const corrected = play({
      now: after(2),
      results: [...homeWins(1), ...homeWins(2, { CAR: [70, 71] })],
      players,
    });
    expect(corrected.pool.decided).toMatchObject({ how: 'last-in', winnerIds: ['b'] });
  });

  it('does not count margins from a later round when an earlier one is decided late', () => {
    const { pool, player } = play({
      now: after(3),
      results: [...homeWins(1), ...homeWins(2), ...homeWins(3, { ESS: [200, 0] })],
      fixture: rounds(1, 4),
      players: { a: picks('ADE', 'BRI', 'ESS'), b: picks('CAR', 'COL', 'ESS') },
    });
    expect(pool.decided).toMatchObject({ round: 2, winnerIds: ['a', 'b'] });
    expect(player('a').margin).toBe(10);
  });

  it('is not decided for a lone entrant until Round 1 has been played', () => {
    const players = { a: picks('ADE') };
    const before = play({ now: new Date(startOf(1) - 1), players });
    expect(before.pool.decided).toBeNull();
    const played = play({ now: after(1), results: homeWins(1), players });
    expect(played.pool.decided).toMatchObject({ round: 1, how: 'last-in', winnerIds: ['a'] });
    const lost = play({ now: after(1), results: homeWins(1), players: { a: picks('BRI') } });
    expect(lost.pool.decided).toMatchObject({ round: 1, how: 'margin', winnerIds: ['a'] });
  });

  it('has no winner when nobody entered', () => {
    const { pool } = play({
      now: after(4),
      results: homeWins(1),
      players: { a: picks(null, 'ADE') },
    });
    expect(pool).toEqual({
      players: [],
      entrants: 0,
      leftAfter: [],
      decided: null,
      waitingOn: null,
    });
  });
});

describe('the match everyone is waiting on', () => {
  // Round 2's last match, WBD v WCE, never gets a result.
  const players = { a: picks('ADE', 'CAR', 'ESS'), b: picks('ADE', 'WCE', 'ESS') };
  const lastStart = startOf(2, 8);
  const noResult = [...homeWins(1), ...homeWins(2, { WBD: null })];
  const waitingAt = (
    now: number,
    results = noResult,
    stored: Record<string, StoredGauntletPick[]> = players
  ) => {
    const { waitingOn } = play({ now: new Date(now), results, players: stored }).pool;
    return waitingOn && [waitingOn.round, ...waitingOn.matches.map((match) => match.matchUid)];
  };

  it('is named once its result is late, and stays named as later rounds are played', () => {
    expect(waitingAt(lastStart - 1)).toBeNull();
    expect(waitingAt(lastStart + 6 * HOUR - 1)).toBeNull();
    expect(waitingAt(lastStart + 6 * HOUR)).toEqual([2, '2026-R2-WBD-WCE']);
    expect(waitingAt(after(3).getTime(), [...noResult, ...homeWins(3)])).toEqual([
      2,
      '2026-R2-WBD-WCE',
    ]);
  });

  it('is not named when no player who can still win picked from it', () => {
    expect(
      waitingAt(after(2).getTime(), noResult, {
        a: picks('ADE', 'CAR'),
        b: picks('ADE', 'ESS'),
        // Out in Round 1, so this Round 2 pick holds nobody up.
        c: picks('BRI', 'WCE'),
      })
    ).toBeNull();
    expect(waitingAt(after(2).getTime(), noResult, {})).toBeNull();
  });

  it('is cleared by an abandoned result, which keeps the player in', () => {
    const { pool, player } = play({
      now: after(2),
      results: [...homeWins(1), ...homeWins(2, { WBD: 'abandoned' })],
      players,
    });
    expect(pool.waitingOn).toBeNull();
    expect(pool.leftAfter.at(-1)).toEqual({ round: 2, left: 2 });
    expect(player('b').outRound).toBeNull();
  });
});

describe('the round in play', () => {
  const at = (now: number, results: TippingResult[] = [], fixture = rounds(1, 4)) =>
    roundInPlay(gauntletSeason(fixture, results, new Date(now)))?.round;

  it('is the first counted round before the season starts', () => {
    expect(at(startOf(1) - 30 * DAY)).toBe(1);
  });

  it('holds while a match is still to start or was started under six hours ago', () => {
    expect(at(startOf(1, 4))).toBe(1);
    expect(at(startOf(1, 8) + 2 * HOUR, homeWins(1, { WBD: null }))).toBe(1);
    expect(at(startOf(1, 8) + 2 * HOUR, homeWins(1))).toBe(2);
  });

  it('moves on without a missing result', () => {
    expect(at(startOf(1, 8) + 6 * HOUR)).toBe(2);
  });

  it('is not held by a match put back past the start of the next round', () => {
    const fixture = [...round(1, { starts: { WBD: startOf(3) } }), ...rounds(2, 4)];
    expect(at(startOf(1, 7) + 7 * HOUR, homeWins(1, { WBD: null }), fixture)).toBe(2);
  });

  it('stays on the last round', () => {
    expect(at(startOf(4) + 30 * DAY, homeWins(4))).toBe(4);
  });

  it('goes back for a player who still has to pick in an earlier round', () => {
    const fixture = [...round(1), ...round(2, { starts: { WBD: startOf(4, 1) } }), ...rounds(3, 4)];
    const { season, player } = play({
      fixture,
      now: after(2),
      results: [...homeWins(1), ...homeWins(2, { WBD: null })],
      players: { late: picks('ADE'), done: picks('ADE', 'CAR') },
    });
    expect(roundInPlay(season, player('late').history)?.round).toBe(2);
    expect(roundInPlay(season, player('done').history)?.round).toBe(3);
  });

  it('is null with no fixture', () => {
    expect(at(startOf(1), [], [])).toBeUndefined();
  });
});
