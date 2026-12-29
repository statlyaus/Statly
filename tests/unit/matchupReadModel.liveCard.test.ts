import { describe, expect, it } from 'vitest';

import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { buildMatchupCard } from '@/server/leagues/matchupReadModel';
import { gamesByClub } from '@/server/leagues/playerGames';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

const categories: FantasyCategoryKey[] = ['goals', 'tackles'];
const categoryDirections = normalizeCategoryDirections(categories);

function team(id: string) {
  return { id, teamName: `Team ${id}`, teamLogoUrl: null };
}

function persistedMatchup(overrides: Record<string, unknown> = {}) {
  return {
    id: 'matchup-1',
    round: 3,
    status: 'SCHEDULED',
    startsAt: null,
    endsAt: null,
    finalizedAt: null,
    winnerMemberId: null,
    homeMemberId: 'home',
    awayMemberId: 'away',
    byeMemberId: null,
    homeMember: team('home'),
    awayMember: team('away'),
    byeMember: null,
    homeCategoryWins: 0,
    awayCategoryWins: 0,
    drawnCategories: 0,
    scores: [],
    ...overrides,
  } as unknown as Parameters<typeof buildMatchupCard>[0]['matchup'];
}

function lineup(playerIds: string[]) {
  return {
    players: playerIds.map((playerId, slotIndex) => ({
      playerId,
      slot: 'MID',
      slotIndex,
      player: { name: playerId, position: 'MID' },
    })),
  };
}

const lineupsByMemberId = new Map([
  ['home', lineup(['h1', 'h2'])],
  ['away', lineup(['a1'])],
]);
const totalsByPlayerId = new Map([
  ['h1', { goals: 2, tackles: 3 }],
  ['h2', { goals: 1, tackles: 1 }],
  ['a1', { goals: 1, tackles: 6 }],
]);

describe('buildMatchupCard live totals', () => {
  it('scores an unfinalized matchup from the live stats the player rows show, as provisional', () => {
    const card = buildMatchupCard({
      matchup: persistedMatchup(),
      categories,
      categoryDirections,
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId,
      totalsByPlayerId,
      liveRound: { available: true, started: true },
    });

    expect(card.status).toBe('LIVE');
    expect(card.provisional).toBe(true);
    expect(
      card.categoryRows.map((row) => [row.category, row.homeValue, row.awayValue, row.winner])
    ).toEqual([
      ['goals', 3, 1, 'home'],
      ['tackles', 4, 6, 'away'],
    ]);
    expect([card.homeCategoryWins, card.awayCategoryWins, card.drawnCategories]).toEqual([1, 1, 0]);
  });

  it('gives a team with no players no values, so a zero never wins a lower-wins category', () => {
    const card = buildMatchupCard({
      matchup: persistedMatchup(),
      categories,
      categoryDirections: { ...categoryDirections, tackles: 'LOW_WINS' },
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId: new Map([['home', lineup(['h1', 'h2'])]]),
      totalsByPlayerId,
      liveRound: { available: true, started: true },
    });

    expect(card.categoryRows.map((row) => [row.homeValue, row.awayValue, row.winner])).toEqual([
      [3, null, 'home'],
      [4, null, 'home'],
    ]);
    expect(card.forfeit).toBeUndefined();
  });

  it('says which side forfeited once the matchup is final', () => {
    const row = (category: string) => ({
      category,
      homeValue: 3,
      awayValue: null,
      direction: 'HIGH_WINS',
      winner: 'home',
      forfeit: 'away',
    });
    const matchup = (status: string) =>
      persistedMatchup({
        status,
        homeCategoryWins: 2,
        scores: [{ memberId: 'home', categoriesJson: [row('goals'), row('tackles')] }],
      });
    const card = (status: string) =>
      buildMatchupCard({
        matchup: matchup(status),
        categories,
        categoryDirections,
        scoringMode: 'H2H_EACH_CATEGORY',
        lineupsByMemberId,
        totalsByPlayerId,
        liveRound: { available: false, started: true },
      });

    expect(card('FINAL').forfeit).toBe('away');
    // Not decided until the round is final.
    expect(card('LIVE').forfeit).toBeUndefined();
  });

  it('keeps a matchup scheduled before any AFL game in the round has started', () => {
    const card = buildMatchupCard({
      matchup: persistedMatchup(),
      categories,
      categoryDirections,
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId,
      totalsByPlayerId: new Map(),
      liveRound: { available: true, started: false },
    });

    expect(card.status).toBe('SCHEDULED');
  });

  it('shows the stored result once the matchup is final', () => {
    const card = buildMatchupCard({
      matchup: persistedMatchup({
        status: 'FINAL',
        homeCategoryWins: 2,
        awayCategoryWins: 0,
        scores: [
          {
            memberId: 'home',
            categoriesJson: [
              {
                category: 'goals',
                homeValue: 9,
                awayValue: 1,
                direction: 'HIGH_WINS',
                winner: 'home',
              },
              {
                category: 'tackles',
                homeValue: 9,
                awayValue: 1,
                direction: 'HIGH_WINS',
                winner: 'home',
              },
            ],
            categoryWins: 2,
            categoryLosses: 0,
            categoryDraws: 0,
            pointsFor: 18,
            pointsAgainst: 2,
            matchupWin: true,
            matchupLoss: false,
            matchupDraw: false,
          },
        ],
      }),
      categories,
      categoryDirections,
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId,
      totalsByPlayerId,
      liveRound: { available: true, started: true },
    });

    expect(card.status).toBe('FINAL');
    expect(card.provisional).toBe(false);
    expect(card.categoryRows.map((row) => row.homeValue)).toEqual([9, 9]);
    expect(card.homeCategoryWins).toBe(2);
  });

  it('keeps the stored state when live stats cannot be loaded', () => {
    const card = buildMatchupCard({
      matchup: persistedMatchup({ status: 'LIVE', homeCategoryWins: 1 }),
      categories,
      categoryDirections,
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId,
      totalsByPlayerId: new Map(),
      liveRound: { available: false, started: false },
    });

    expect(card.status).toBe('LIVE');
    expect(card.homeCategoryWins).toBe(1);
  });

  it('exposes homeRatio and awayRatio disposal volume on ratio category rows for live and final matchups', () => {
    const ratioCategories: FantasyCategoryKey[] = ['goals', 'disposalEffPct'];
    const ratioDirections = normalizeCategoryDirections(ratioCategories);
    const liveCard = buildMatchupCard({
      matchup: persistedMatchup(),
      categories: ratioCategories,
      categoryDirections: ratioDirections,
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId,
      totalsByPlayerId: new Map([
        ['h1', { goals: 2, effectiveDisposals: 120, disposals: 160 }],
        ['h2', { goals: 1, effectiveDisposals: 78, disposals: 100 }],
        ['a1', { goals: 1, effectiveDisposals: 84, disposals: 109 }],
      ]),
      liveRound: { available: true, started: true },
    });

    expect(liveCard.categoryRows[0]?.homeRatio).toBeUndefined();
    expect(liveCard.categoryRows[1]).toMatchObject({
      category: 'disposalEffPct',
      homeRatio: { numerator: 198, denominator: 260 },
      awayRatio: { numerator: 84, denominator: 109 },
      winner: 'away',
    });

    const finalCard = buildMatchupCard({
      matchup: persistedMatchup({
        status: 'FINAL',
        homeCategoryWins: 1,
        awayCategoryWins: 0,
        scores: [
          {
            memberId: 'home',
            categoriesJson: [
              {
                category: 'disposalEffPct',
                homeValue: 76.2,
                awayValue: 75.0,
                homeRatio: { numerator: 198, denominator: 260 },
                awayRatio: { numerator: 150, denominator: 200 },
                direction: 'HIGH_WINS',
                winner: 'home',
              },
            ],
            categoryWins: 1,
            categoryLosses: 0,
            categoryDraws: 0,
            pointsFor: 0,
            pointsAgainst: 0,
            matchupWin: true,
            matchupLoss: false,
            matchupDraw: false,
          },
        ],
      }),
      categories: ['disposalEffPct'],
      categoryDirections: normalizeCategoryDirections(['disposalEffPct']),
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId,
      totalsByPlayerId: new Map(),
      liveRound: { available: true, started: true },
    });

    expect(finalCard.categoryRows[0]).toMatchObject({
      category: 'disposalEffPct',
      homeRatio: { numerator: 198, denominator: 260 },
      awayRatio: { numerator: 150, denominator: 200 },
    });
  });

  it('computes provisionalProjection on LIVE matchups from actual + remaining starters averages with pooled DE% and LOW_WINS', () => {
    const projCategories: FantasyCategoryKey[] = ['goals', 'clangers', 'disposalEffPct'];
    const projDirections = normalizeCategoryDirections(projCategories, {
      goals: 'HIGH_WINS',
      clangers: 'LOW_WINS',
      disposalEffPct: 'HIGH_WINS',
    });
    const statSource = (games: number, stats: Record<string, number>) => ({
      games,
      dataThrough: null,
      stats,
      basisByStat: Object.fromEntries(Object.keys(stats).map((key) => [key, 'TOTAL' as const])),
    });
    const clubGames = gamesByClub(
      [
        {
          matchUid: 'm1',
          homeClub: 'Sydney',
          awayClub: 'Geelong',
          startsAt: null,
          state: 'FINAL',
          homePoints: 90,
          awayPoints: 80,
        },
        {
          matchUid: 'm2',
          homeClub: 'Carlton',
          awayClub: 'Richmond',
          startsAt: null,
          state: 'SCHEDULED',
          homePoints: null,
          awayPoints: null,
        },
        {
          matchUid: 'm3',
          homeClub: 'Melbourne',
          awayClub: 'Hawthorn',
          startsAt: null,
          state: 'IN_PROGRESS',
          homePoints: null,
          awayPoints: null,
        },
      ],
      []
    );
    const projLineups = new Map([
      [
        'home',
        {
          players: [
            {
              playerId: 'h-final',
              slot: 'MID',
              slotIndex: 0,
              player: { name: 'H Final', position: 'MID', club: 'SYD' },
            },
            {
              playerId: 'h-rem',
              slot: 'FWD',
              slotIndex: 0,
              player: { name: 'H Rem', position: 'FWD', club: 'CAR' },
            },
            // Interchange must NEVER be added to the projection.
            {
              playerId: 'h-int',
              slot: 'INTERCHANGE',
              slotIndex: 0,
              player: { name: 'H Int', position: 'MID', club: 'CAR' },
            },
          ],
        },
      ],
      [
        'away',
        {
          players: [
            {
              playerId: 'a-final',
              slot: 'MID',
              slotIndex: 0,
              player: { name: 'A Final', position: 'MID', club: 'SYD' },
            },
            {
              playerId: 'a-live',
              slot: 'FWD',
              slotIndex: 0,
              player: { name: 'A Live', position: 'FWD', club: 'MEL' },
            },
          ],
        },
      ],
    ]);
    const liveTotals = new Map([
      ['h-final', { goals: 2, clangers: 2, effectiveDisposals: 15, disposals: 20 }],
      ['a-final', { goals: 3, clangers: 4, effectiveDisposals: 18, disposals: 20 }],
    ]);
    const seasonStatsByPlayerId = new Map([
      // h-rem: 2.5 goals/g, 3.0 clangers/g, 17/20 eff/disp per game
      [
        'h-rem',
        statSource(10, { goals: 25, clangers: 30, effectiveDisposals: 170, disposals: 200 }),
      ],
      // h-int (interchange): huge numbers that must be ignored
      [
        'h-int',
        statSource(10, { goals: 100, clangers: 100, effectiveDisposals: 100, disposals: 1000 }),
      ],
      // a-live: 1.0 goals/g, 0.5 clangers/g, 6/10 eff/disp per game
      [
        'a-live',
        statSource(10, { goals: 10, clangers: 5, effectiveDisposals: 60, disposals: 100 }),
      ],
    ]);

    const card = buildMatchupCard({
      matchup: persistedMatchup(),
      categories: projCategories,
      categoryDirections: projDirections,
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId: projLineups,
      totalsByPlayerId: liveTotals,
      liveRound: { available: true, started: true },
      clubGames,
      seasonStatsByPlayerId,
    });

    // Main card stays 100% factual:
    // goals: 2 vs 3 (away), clangers LOW_WINS: 2 vs 4 (home), DE%: 75.0 vs 90.0 (away)
    expect(
      card.categoryRows.map((row) => [row.category, row.homeValue, row.awayValue, row.winner])
    ).toEqual([
      ['goals', 2, 3, 'away'],
      ['clangers', 2, 4, 'home'],
      ['disposalEffPct', 75, 90, 'away'],
    ]);
    expect([card.homeCategoryWins, card.awayCategoryWins, card.drawnCategories]).toEqual([1, 2, 0]);

    // Projected finish:
    // goals: home 2 + 2.5 = 4.5, away 3 + 1.0 = 4.0 -> home wins
    // clangers (LOW_WINS): home 2 + 3.0 = 5.0, away 4 + 0.5 = 4.5 -> away wins
    // DE%: home (15 + 17) / (20 + 20) = 32/40 = 80.0%, away (18 + 6) / (20 + 10) = 24/30 = 80.0% -> draw
    expect(card.provisionalProjection).toBeDefined();
    expect(card.provisionalProjection?.homeRemainingStarters).toBe(1);
    expect(card.provisionalProjection?.awayRemainingStarters).toBe(1);
    expect([
      card.provisionalProjection?.homeCategoryWins,
      card.provisionalProjection?.awayCategoryWins,
      card.provisionalProjection?.drawnCategories,
    ]).toEqual([1, 1, 1]);
    expect(
      card.provisionalProjection?.categoryRows.map((row) => [
        row.category,
        row.homeValue,
        row.awayValue,
        row.winner,
      ])
    ).toEqual([
      ['goals', 4.5, 4, 'home'],
      ['clangers', 5, 4.5, 'away'],
      ['disposalEffPct', 80, 80, 'draw'],
    ]);
  });

  it('omits provisionalProjection when no active non-interchange starter remains or matchup is not LIVE', () => {
    const clubGames = gamesByClub(
      [
        {
          matchUid: 'm1',
          homeClub: 'Sydney',
          awayClub: 'Geelong',
          startsAt: null,
          state: 'FINAL',
          homePoints: 90,
          awayPoints: 80,
        },
        {
          matchUid: 'm2',
          homeClub: 'Carlton',
          awayClub: 'Richmond',
          startsAt: null,
          state: 'SCHEDULED',
          homePoints: null,
          awayPoints: null,
        },
      ],
      []
    );
    const onlyInterchangeLeft = new Map([
      [
        'home',
        {
          players: [
            {
              playerId: 'h1',
              slot: 'MID',
              slotIndex: 0,
              player: { name: 'H1', position: 'MID', club: 'SYD' },
            },
            {
              playerId: 'h2',
              slot: 'INTERCHANGE',
              slotIndex: 0,
              player: { name: 'H2', position: 'MID', club: 'CAR' },
            },
          ],
        },
      ],
      [
        'away',
        {
          players: [
            {
              playerId: 'a1',
              slot: 'MID',
              slotIndex: 0,
              player: { name: 'A1', position: 'MID', club: 'SYD' },
            },
          ],
        },
      ],
    ]);
    const seasonStatsByPlayerId = new Map([
      [
        'h2',
        {
          games: 10,
          dataThrough: null,
          stats: { goals: 20 },
          basisByStat: { goals: 'TOTAL' as const },
        },
      ],
    ]);

    const liveNoActiveLeft = buildMatchupCard({
      matchup: persistedMatchup(),
      categories: ['goals'],
      categoryDirections: normalizeCategoryDirections(['goals']),
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId: onlyInterchangeLeft,
      totalsByPlayerId,
      liveRound: { available: true, started: true },
      clubGames,
      seasonStatsByPlayerId,
    });
    expect(liveNoActiveLeft.provisionalProjection).toBeUndefined();

    const scheduledCard = buildMatchupCard({
      matchup: persistedMatchup(),
      categories: ['goals'],
      categoryDirections: normalizeCategoryDirections(['goals']),
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId: new Map([
        [
          'home',
          {
            players: [
              {
                playerId: 'h2',
                slot: 'MID',
                slotIndex: 0,
                player: { name: 'H2', position: 'MID', club: 'CAR' },
              },
            ],
          },
        ],
        [
          'away',
          {
            players: [
              {
                playerId: 'a1',
                slot: 'MID',
                slotIndex: 0,
                player: { name: 'A1', position: 'MID', club: 'SYD' },
              },
            ],
          },
        ],
      ]),
      totalsByPlayerId: new Map(),
      liveRound: { available: true, started: false },
      clubGames,
      seasonStatsByPlayerId,
    });
    expect(scheduledCard.provisionalProjection).toBeUndefined();
  });

  it('does not double-count IN_PROGRESS starters who already have live stats in actualTotals', () => {
    const projCategories: FantasyCategoryKey[] = ['goals', 'tackles', 'disposalEffPct'];
    const projDirections = normalizeCategoryDirections(projCategories);
    const statSource = (games: number, stats: Record<string, number>) => ({
      games,
      dataThrough: null,
      stats,
      basisByStat: Object.fromEntries(Object.keys(stats).map((key) => [key, 'TOTAL' as const])),
    });
    const clubGames = gamesByClub(
      [
        {
          matchUid: 'm1',
          homeClub: 'Melbourne',
          awayClub: 'Hawthorn',
          startsAt: null,
          state: 'IN_PROGRESS',
          homePoints: null,
          awayPoints: null,
        },
        {
          matchUid: 'm2',
          homeClub: 'Sydney',
          awayClub: 'Geelong',
          startsAt: null,
          state: 'FINAL',
          homePoints: 90,
          awayPoints: 80,
        },
      ],
      []
    );
    const projLineups = new Map([
      [
        'home',
        {
          players: [
            {
              playerId: 'h-live',
              slot: 'MID',
              slotIndex: 0,
              player: { name: 'H Live', position: 'MID', club: 'MEL' },
            },
          ],
        },
      ],
      [
        'away',
        {
          players: [
            {
              playerId: 'a-final',
              slot: 'MID',
              slotIndex: 0,
              player: { name: 'A Final', position: 'MID', club: 'SYD' },
            },
          ],
        },
      ],
    ]);
    // h-live is IN_PROGRESS and already has 3 goals (> 2.5 avg), 2 tackles (< 6.0 avg),
    // and 8/10 eff/disp (< 20 avg disp at 80% DE%).
    const liveTotals = new Map([
      ['h-live', { goals: 3, tackles: 2, effectiveDisposals: 8, disposals: 10 }],
      ['a-final', { goals: 2, tackles: 5, effectiveDisposals: 15, disposals: 20 }],
    ]);
    const seasonStatsByPlayerId = new Map([
      [
        'h-live',
        statSource(10, { goals: 25, tackles: 60, effectiveDisposals: 160, disposals: 200 }),
      ],
    ]);

    const card = buildMatchupCard({
      matchup: persistedMatchup(),
      categories: projCategories,
      categoryDirections: projDirections,
      scoringMode: 'H2H_EACH_CATEGORY',
      lineupsByMemberId: projLineups,
      totalsByPlayerId: liveTotals,
      liveRound: { available: true, started: true },
      clubGames,
      seasonStatsByPlayerId,
    });

    // goals: live 3 already exceeds 2.5 avg -> stays 3 (not 5.5)
    // tackles: live 2 + remaining upside (6.0 - 2 = 4.0) -> 6.0 (not 8.0)
    // DE%: live 8/10 + remaining 10 disposals at 80% (8/10) -> 16/20 = 80.0% (not 24/30)
    expect(
      card.provisionalProjection?.categoryRows.map((row) => [
        row.category,
        row.homeValue,
        row.homeRatio,
      ])
    ).toEqual([
      ['goals', 3, undefined],
      ['tackles', 6, undefined],
      ['disposalEffPct', 80, { numerator: 16, denominator: 20 }],
    ]);
  });
});
