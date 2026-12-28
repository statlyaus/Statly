import { describe, expect, it } from 'vitest';

import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { buildMatchupCard } from '@/server/leagues/matchupReadModel';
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
});
