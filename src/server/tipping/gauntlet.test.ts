import type { PrismaClient } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import { loadGauntletCard, loadGauntletView } from './gauntlet';
import { announceGauntletResults } from './gauntletResult';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const BASE = Date.parse('2026-03-12T08:30:00Z');
const PAIRS = [
  ['Adelaide', 'ADE', 'Brisbane', 'BRI'],
  ['Carlton', 'CAR', 'Collingwood', 'COL'],
  ['Essendon', 'ESS', 'Fremantle', 'FRE'],
] as const;
const startOf = (round: number, match = 0) => BASE + (round - 1) * 7 * DAY + match * 3 * HOUR;
const uid = (round: number, club: string) => {
  const [, home, , away] = PAIRS.find(([h, , a]) => h === club || a === club)!;
  return `2026-R${round}-${home}-${away}`;
};

const FIXTURE = [1, 2, 3, 4].flatMap((round) =>
  PAIRS.map(([homeTeam, , awayTeam], index) => ({
    matchUid: uid(round, homeTeam),
    season: 2026,
    roundNumber: round,
    homeTeam,
    awayTeam,
    venue: 'M.C.G.',
    startTimeUtc: new Date(startOf(round, index)),
    status: 'scheduled',
    lastUpdatedAt: new Date(BASE),
  }))
);

/** Home margins for a round's three matches; null for no result yet. */
function results(round: number, ...margins: (number | null)[]) {
  return margins.flatMap((margin, index) => {
    const [homeClub, , awayClub] = PAIRS[index];
    if (margin === null) return [];
    return [
      {
        matchUid: uid(round, homeClub),
        season: 2026,
        round,
        homeClub,
        awayClub,
        homePoints: 80 + margin,
        awayPoints: 80,
        status: 'FINAL',
      },
    ];
  });
}

interface Player {
  readonly name: string;
  readonly picks: readonly (string | null)[];
}
type Players = Record<string, Player>;

/** A game whose results check runs before every read, unless `announce` is false. */
function setup(
  players: Players,
  resultRows: ReturnType<typeof results> = [],
  fixture = FIXTURE,
  announce = true
) {
  const users = Object.entries(players).map(([id, { name }]) => ({ id, displayName: name }));
  const picks = Object.entries(players).flatMap(([userId, player]) =>
    player.picks.flatMap((pickedClub, index) =>
      pickedClub
        ? [
            {
              userId,
              season: 2026,
              round: index + 1,
              matchUid: uid(index + 1, pickedClub),
              pickedClub,
            },
          ]
        : []
    )
  );
  let stored: Record<string, unknown> | null = null;
  const client = {
    $transaction: (work: (tx: unknown) => unknown) => work(client),
    $executeRaw: async () => 0,
    tippingGauntletResult: {
      findUnique: async () => stored,
      create: async ({ data }: { data: { winners: { create: object[] } } }) => {
        const winners = data.winners.create.map((row, index) => ({ id: `w${index}`, ...row }));
        stored = { ...data, winners };
      },
    },
    aflMatch: { findMany: async () => fixture },
    aflMatchResult: { findMany: async () => resultRows },
    tippingGauntletPick: {
      findMany: async () => picks,
      groupBy: async () => (picks.length > 0 ? [{ season: 2026 }] : []),
    },
    user: { findMany: async () => users },
  } as unknown as PrismaClient;
  const check = async (now: number) => {
    if (announce) await announceGauntletResults(new Date(now), client);
  };
  return {
    view: async (userId: string, now: number, round?: number) => {
      await check(now);
      return loadGauntletView({ userId, season: 2026, round, now: new Date(now) }, client);
    },
    card: async (userId: string, now: number) => {
      await check(now);
      return loadGauntletCard({ userId, season: 2026, now: new Date(now) }, client);
    },
  };
}

const PLAYERS: Players = {
  'uid-ann': { name: 'Ann', picks: ['Adelaide', 'Carlton'] },
  'uid-bob': { name: 'Bob', picks: ['Carlton', 'Adelaide'] },
  'uid-cat': { name: 'Cat', picks: ['Essendon', 'Fremantle'] },
  'uid-dan': { name: 'Dan', picks: ['Brisbane'] },
};
const ROUND_ONE = results(1, 10, 30, 20);

describe('phases', () => {
  it('has nothing to show before the fixture is loaded', async () => {
    const game = setup({}, [], []);
    expect(await game.view('uid-new', BASE)).toMatchObject({
      phase: 'no-fixture',
      round: null,
      pickerRound: null,
      pickBy: null,
      matches: [],
      players: [],
    });
  });

  it('takes entries until the first match of Round 1 starts, then closes', async () => {
    const game = setup(PLAYERS);
    const close = new Date(startOf(1)).toISOString();
    expect(await game.view('uid-new', startOf(1) - 1)).toMatchObject({
      phase: 'entry',
      round: 1,
      entriesClose: close,
      pickBy: close,
      entrants: 4,
      shownRound: null,
      roundUnderWay: false,
      history: [],
      clubsLeft: 6,
    });
    expect(await game.view('uid-new', startOf(1))).toMatchObject({
      phase: 'closed',
      pickBy: null,
      rank: null,
    });
  });

  it('shows an entrant their pick, and no deadline once they have one', async () => {
    const game = setup(PLAYERS);
    expect(await game.view('uid-ann', startOf(1) - 1)).toMatchObject({
      phase: 'in',
      pick: {
        club: 'Adelaide',
        startTimeUtc: new Date(startOf(1)).toISOString(),
        outcome: 'open',
        margin: null,
      },
      pickBy: null,
      clubsLeft: 5,
    });
  });

  it('gives a player still in without a pick the start of the last match they can use', async () => {
    const game = setup(PLAYERS, ROUND_ONE);
    const picked = { ...PLAYERS, 'uid-cat': { name: 'Cat', picks: ['Essendon'] } };
    expect((await game.view('uid-cat', startOf(2) - 1)).pickBy).toBeNull();
    expect(await setup(picked, ROUND_ONE).view('uid-cat', startOf(2) - 1)).toMatchObject({
      phase: 'in',
      round: 2,
      pick: null,
      pickBy: new Date(startOf(2, 2)).toISOString(),
      history: [
        { round: 1, outcome: 'won' },
        { round: 2, outcome: 'none' },
      ],
    });
  });

  it('tells a player who went out how it happened', async () => {
    const game = setup(PLAYERS, ROUND_ONE);
    expect(await game.view('uid-dan', startOf(2) - 1)).toMatchObject({
      phase: 'out',
      stillIn: 3,
      entrants: 4,
      rank: null,
      out: { round: 1, outcome: 'lost', club: 'Brisbane', opponent: 'Adelaide', margin: 10 },
    });
  });
});

describe('what other players can see', () => {
  // Round 2: Carlton (3 hours in) and Fremantle (6 hours in) are still to start.
  const during = startOf(2) + HOUR;

  it('is the same whatever a hidden pick is, or if there is none', async () => {
    const viewWith = (club: string | null) =>
      setup({ ...PLAYERS, 'uid-ann': { name: 'Ann', picks: ['Adelaide', club] } }, ROUND_ONE).view(
        'uid-bob',
        during
      );
    const carlton = await viewWith('Carlton');
    expect(await viewWith('Fremantle')).toEqual(carlton);
    expect(await viewWith(null)).toEqual(carlton);
    expect(carlton.players.map((row) => [row.name, row.margin, row.pick])).toEqual([
      ['Bob', 30, { club: 'Adelaide', opponent: 'Brisbane', outcome: 'pending', margin: null }],
      ['Cat', 20, 'hidden'],
      ['Ann', 10, 'hidden'],
    ]);
  });

  it('says a pick has no match only once it is too late to pick again', async () => {
    const withoutCarlton = FIXTURE.filter((match) => match.matchUid !== uid(2, 'Carlton'));
    const game = setup(PLAYERS, ROUND_ONE, withoutCarlton);
    const annAt = async (now: number) =>
      (await game.view('uid-bob', now)).players.find((row) => row.name === 'Ann')?.pick;
    expect(await annAt(startOf(2, 2) - 1)).toBe('hidden');
    expect(await annAt(startOf(2, 2))).toBe('no-match');
  });

  it('never includes a user id', async () => {
    const live = setup(PLAYERS, ROUND_ONE);
    const over = setup(PLAYERS, [...ROUND_ONE, ...results(2, 5, -5, 5)]);
    for (const view of [
      await live.view('uid-bob', during),
      await over.view('uid-new', startOf(2) + 3 * DAY),
    ]) {
      expect(JSON.stringify(view)).not.toContain('uid-');
    }
  });

  it('lists who has gone out in the round so far, once their match has shown it', async () => {
    const game = setup(PLAYERS, [...ROUND_ONE, ...results(2, -12)]);
    const view = await game.view('uid-ann', startOf(2) + 2 * HOUR);
    expect(view.outThisRound).toEqual([
      {
        rank: 1,
        name: 'Bob',
        isYou: false,
        margin: 30,
        outRound: 2,
        pick: { club: 'Adelaide', opponent: 'Brisbane', outcome: 'lost', margin: 12 },
      },
    ]);
    expect(view).toMatchObject({ outThisRoundTotal: 1, playersTotal: 2, rank: 2, stillIn: 2 });
  });
});

describe('a result that never comes', () => {
  it('names the match to everyone, without saying who picked from it', async () => {
    const game = setup(PLAYERS, [...ROUND_ONE, ...results(2, 5, 5, null)]);
    const now = startOf(2, 2) + 6 * HOUR;
    for (const viewer of ['uid-ann', 'uid-dan', 'uid-new']) {
      expect((await game.view(viewer, now)).waitingOn).toEqual({
        round: 2,
        matches: [
          {
            homeTeam: 'Essendon',
            awayTeam: 'Fremantle',
            startTimeUtc: new Date(startOf(2, 2)).toISOString(),
          },
        ],
      });
    }
    expect((await game.view('uid-ann', now - 1)).waitingOn).toBeNull();
  });

  it('says the viewer’s own result is late once the match cannot still be on', async () => {
    const lastRound = FIXTURE.filter((row) => row.roundNumber <= 2);
    const game = setup(PLAYERS, [...ROUND_ONE, ...results(2, 5, 5, null)], lastRound);
    const now = startOf(2, 2) + 6 * HOUR;
    expect((await game.card('uid-cat', now - 1)).pick?.resultLate).toBe(false);
    expect((await game.card('uid-cat', now)).pick).toMatchObject({
      outcome: 'pending',
      resultLate: true,
    });
    expect((await game.card('uid-ann', now)).pick?.resultLate).toBe(false);
  });
});

describe('names', () => {
  it('calls an account with no name of its own Player, and asks that player for one', async () => {
    const game = setup({
      a: { name: 'Tipster', picks: ['Adelaide'] },
      b: { name: '  ', picks: ['Carlton'] },
      c: { name: 'Cat', picks: ['Essendon'] },
    });
    const view = await game.view('a', BASE - DAY);
    expect(view.players.map((row) => row.name)).toEqual(['Cat', 'Player', 'Player']);
    expect(view.needsName).toBe(true);
    expect((await game.view('c', BASE - DAY)).needsName).toBe(false);
    expect((await game.view('no-row', BASE - DAY)).needsName).toBe(true);
  });
});

describe('the picker', () => {
  it('opens a later round to pick ahead, and falls back to the round in play', async () => {
    const game = setup(
      { ...PLAYERS, 'uid-ann': { name: 'Ann', picks: ['Adelaide', 'Carlton', 'Essendon'] } },
      ROUND_ONE
    );
    const now = startOf(2) - DAY;
    expect(await game.view('uid-ann', now, 3)).toMatchObject({
      round: 2,
      pickerRound: 3,
      nextRound: 3,
      pickerNextRound: 4,
      pick: { club: 'Carlton' },
      aheadPick: { club: 'Essendon', startTimeUtc: new Date(startOf(3, 2)).toISOString() },
      matches: [
        { homeTeam: 'Adelaide', homeUsedInRound: 1, awayUsedInRound: null },
        { homeTeam: 'Carlton', homeUsedInRound: 2, awayUsedInRound: null },
        { homeTeam: 'Essendon', homeUsedInRound: null, awayUsedInRound: null },
      ],
    });
    for (const round of [0, 1, 9]) {
      expect(await game.view('uid-ann', now, round)).toMatchObject({
        pickerRound: 2,
        aheadPick: null,
      });
    }
  });

  it('shows the tip sheet’s ladder and form once there are results, and the scores', async () => {
    const before = await setup(PLAYERS).view('uid-ann', BASE - DAY);
    expect(before.matches[0]).toMatchObject({
      intel: { homeLadder: null, homeForm: [] },
      score: null,
      started: false,
    });
    const game = setup(PLAYERS, [...ROUND_ONE, ...results(2, 5)]);
    const [first] = (await game.view('uid-ann', startOf(2) + 2 * HOUR)).matches;
    expect(first).toMatchObject({
      intel: { homeLadder: { wins: 2, losses: 0, draws: 0 } },
      score: { home: 85, away: 80 },
      started: true,
      abandoned: false,
    });
  });
});

describe('the result', () => {
  const afterTwo = startOf(2) + 3 * DAY;

  it('names the last player in and how the last one out went', async () => {
    const game = setup(PLAYERS, [...ROUND_ONE, ...results(2, 7, 3, null)]);
    expect((await game.view('uid-ann', afterTwo)).result).toBeNull();
    const two = { ...PLAYERS };
    delete two['uid-cat'];
    const view = await setup(two, [...ROUND_ONE, ...results(2, -7, 3, 1)]).view(
      'uid-ann',
      afterTwo
    );
    expect(view).toMatchObject({
      phase: 'finished',
      round: 2,
      stillIn: 1,
      winners: [{ name: 'Ann', isYou: true }],
      leftAfter: [
        { round: 1, left: 2 },
        { round: 2, left: 1 },
      ],
      result: {
        how: 'last-in',
        round: 2,
        margin: 13,
        roundsSurvived: 2,
        runnerUp: null,
        lastOut: { name: 'Bob', isYou: false, club: 'Adelaide', opponent: 'Brisbane', margin: 7 },
      },
      outThisRound: [],
    });
    expect(view.result?.winnerHistory.map((entry) => entry.club)).toEqual(['Adelaide', 'Carlton']);
    expect(view.players.map((row) => [row.rank, row.name, row.outRound])).toEqual([
      [1, 'Ann', null],
      [2, 'Bob', 2],
      [3, 'Dan', 1],
    ]);
    // Everyone's last pick, not only those still in for the deciding round.
    expect(view.players.map((row) => row.pick)).toMatchObject([
      { club: 'Carlton', outcome: 'won', margin: 3 },
      { club: 'Adelaide', outcome: 'lost', margin: 7 },
      { club: 'Brisbane', outcome: 'lost', margin: 10 },
    ]);
  });

  it('puts winners first, then the latest out, the margin and the name', async () => {
    const players: Players = {
      a: { name: 'Zoe', picks: ['Carlton', 'Brisbane'] },
      b: { name: 'Abe', picks: ['Carlton', 'Fremantle'] },
      c: { name: 'Lou', picks: ['Essendon', 'Collingwood'] },
      d: { name: 'Max', picks: ['Brisbane'] },
      e: { name: 'Eve', picks: ['Fremantle'] },
    };
    const all = [...ROUND_ONE, ...results(2, 5, 5, 5)];
    const view = await setup(players, all).view('a', afterTwo);
    expect(view.players.map((row) => [row.rank, row.name])).toEqual([
      [1, 'Abe'],
      [1, 'Zoe'],
      [3, 'Lou'],
      [4, 'Eve'],
      [4, 'Max'],
    ]);
    expect(view.result).toMatchObject({ how: 'margin', contenders: 3, runnerUp: null });
    expect(view.result?.winners).toEqual([
      { name: 'Abe', isYou: false },
      { name: 'Zoe', isYou: true },
    ]);

    const outright = { a: players.a, c: players.c, d: players.d };
    expect((await setup(outright, all).view('d', afterTwo)).result).toMatchObject({
      how: 'margin',
      margin: 30,
      roundsSurvived: 1,
      contenders: 2,
      runnerUp: { name: 'Lou', isYou: false, behind: 10 },
      lastOut: null,
    });
  });

  it('names nobody, and gives nothing away, until the result is stored', async () => {
    const game = setup(PLAYERS, [...ROUND_ONE, ...results(2, -7, 3, 1)], FIXTURE, false);
    const view = await game.view('uid-dan', afterTwo);
    expect(view).toMatchObject({
      phase: 'deciding',
      round: 2,
      entrants: 4,
      stillIn: 3,
      winners: [],
      result: null,
      players: [],
      outThisRound: [],
      nextRound: null,
      leftAfter: [{ round: 1, left: 3 }],
    });
    expect(JSON.stringify(view)).not.toContain('Ann');
    expect(await game.card('uid-dan', afterTwo)).toMatchObject({
      phase: 'deciding',
      winners: [],
      out: { round: 1, outcome: 'lost' },
    });
  });

  it('reports a season that fails, and still announces the others', async () => {
    const failure = new Error('bad season');
    const runs = [() => Promise.reject(failure), async () => ({ isNew: true })];
    const client = {
      tippingGauntletPick: { groupBy: async () => [{ season: 2025 }, { season: 2026 }] },
      $transaction: () => runs.shift()!(),
    } as unknown as PrismaClient;
    await expect(announceGauntletResults(new Date(afterTwo), client)).resolves.toEqual({
      announced: [2026],
      failed: [{ season: 2025, error: failure }],
    });
  });

  it('gives the card the winner and no other player', async () => {
    const card = await setup(PLAYERS, [...ROUND_ONE, ...results(2, -7, 3, 1)]).card(
      'uid-bob',
      afterTwo
    );
    expect(card).toEqual({
      season: 2026,
      phase: 'finished',
      round: 2,
      entrants: 4,
      stillIn: 1,
      roundsSurvived: 1,
      pick: {
        club: 'Adelaide',
        startTimeUtc: new Date(startOf(2)).toISOString(),
        outcome: 'lost',
        margin: 7,
        resultLate: false,
      },
      pickBy: null,
      out: null,
      winners: [{ name: 'Ann', isYou: false }],
    });
  });
});

describe('a big pool', () => {
  it('sends 200 rows with the viewer among them, and the full count', async () => {
    const players = Object.fromEntries(
      Array.from({ length: 250 }, (_, index) => [
        `p${index}`,
        { name: `Player ${String(index).padStart(3, '0')}`, picks: ['Adelaide'] },
      ])
    );
    const view = await setup(players).view('p249', BASE - DAY);
    expect(view.players).toHaveLength(200);
    expect(view.playersTotal).toBe(250);
    expect(view.players.at(-1)).toMatchObject({ name: 'Player 249', isYou: true });
  });
});
