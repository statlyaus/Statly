import { describe, expect, it } from 'vitest';

import {
  compareTradeSelections,
  computeTeamCategoryRanks,
  formatOrdinalRank,
  formatUnevenDealNote,
  summarizeTradeComparisons,
} from '@/components/league/trades/tradeComparison';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

const dataset: LeaguePlayerStatDatasetDto = {
  context: {
    basis: 'PER_GAME',
    period: 'SEASON',
    season: 2026,
    availableSeasons: [2026],
    dataThrough: '2026-07-20',
  },
  columns: [
    {
      key: 'kicks',
      label: 'Kicks',
      shortLabel: 'K',
      format: 'number',
      direction: 'HIGH_WINS',
    },
    {
      key: 'clangers',
      label: 'Clangers',
      shortLabel: 'CL',
      format: 'number',
      direction: 'LOW_WINS',
    },
    {
      key: 'disposalEffPct',
      label: 'Disposal Efficiency %',
      shortLabel: 'DE%',
      format: 'percentage',
      direction: 'HIGH_WINS',
    },
  ],
  playersById: {
    sendOne: {
      gamesPlayed: 10,
      values: { kicks: 10, clangers: 3, disposalEffPct: 80 },
      ratioInputs: { disposalEffPct: { numerator: 24, denominator: 30 } },
    },
    sendTwo: {
      gamesPlayed: 10,
      values: { kicks: 20, clangers: 1, disposalEffPct: 50 },
      ratioInputs: { disposalEffPct: { numerator: 5, denominator: 10 } },
    },
    receive: {
      gamesPlayed: 10,
      values: { kicks: 16, clangers: 0, disposalEffPct: 70 },
      ratioInputs: { disposalEffPct: { numerator: 14, denominator: 20 } },
    },
    noRatioA: {
      gamesPlayed: 10,
      values: { kicks: 12, clangers: 2, disposalEffPct: 80 },
    },
    noRatioB: {
      gamesPlayed: 10,
      values: { kicks: 14, clangers: 2, disposalEffPct: 60 },
    },
    incomplete: {
      gamesPlayed: 0,
      values: { kicks: null, clangers: 2, disposalEffPct: null },
    },
  },
};

describe('trade comparison', () => {
  it('sums counting-stat per-game contributions across packages', () => {
    const [kicks] = compareTradeSelections(['sendOne', 'sendTwo'], ['receive'], dataset);

    expect(kicks).toMatchObject({
      sendingAverage: 30,
      receivingAverage: 16,
      favourableDifference: -14,
      outcome: 'unfavourable',
    });
  });

  it('uses category direction and preserves real zero values when summing', () => {
    const [, clangers] = compareTradeSelections(['sendOne', 'sendTwo'], ['receive'], dataset);

    expect(clangers).toMatchObject({
      sendingAverage: 4,
      receivingAverage: 0,
      favourableDifference: 4,
      outcome: 'favourable',
    });
  });

  it('pools ratio categories by volume when ratioInputs are available', () => {
    const [, , de] = compareTradeSelections(['sendOne', 'sendTwo'], ['receive'], dataset);

    // (24 + 5) / (30 + 10) * 100 = 72.5%, not the unweighted mean 65.0%
    expect(de).toMatchObject({
      sendingAverage: 72.5,
      receivingAverage: 70,
      favourableDifference: -2.5,
      outcome: 'unfavourable',
    });
  });

  it('falls back cleanly to unweighted mean for ratio categories without ratioInputs', () => {
    const [, , de] = compareTradeSelections(['noRatioA', 'noRatioB'], ['receive'], dataset);

    expect(de).toMatchObject({
      sendingAverage: 70,
      receivingAverage: 70,
      favourableDifference: 0,
      outcome: 'even',
    });
  });

  it('skips null unplayed throw-ins when other package players have stats', () => {
    const [kicks, , de] = compareTradeSelections(['sendOne', 'incomplete'], ['receive'], dataset);

    expect(kicks).toMatchObject({
      sendingAverage: 10,
      receivingAverage: 16,
      favourableDifference: 6,
      outcome: 'favourable',
    });
    expect(de).toMatchObject({
      sendingAverage: 80,
      receivingAverage: 70,
      favourableDifference: -10,
      outcome: 'unfavourable',
    });
  });

  it('marks a category unavailable only when no player on a side has stats', () => {
    const [kicks] = compareTradeSelections(['incomplete'], ['receive'], dataset);

    expect(kicks).toMatchObject({
      sendingAverage: null,
      receivingAverage: 16,
      favourableDifference: null,
      outcome: 'unavailable',
    });
  });

  it('summarizes favourable, even, and unavailable category outcomes', () => {
    const [favourable] = compareTradeSelections(['sendOne'], ['receive'], dataset);
    const [unavailable] = compareTradeSelections(['incomplete'], ['receive'], dataset);

    expect(
      summarizeTradeComparisons([
        favourable,
        favourable,
        { ...favourable, outcome: 'even' },
        unavailable,
      ])
    ).toEqual({ gained: 2, lost: 0, even: 1, unavailable: 1 });
  });

  it('counts unfavourable category outcomes as lost', () => {
    const [comparison] = compareTradeSelections(['sendOne'], ['receive'], dataset);

    expect(summarizeTradeComparisons([{ ...comparison, outcome: 'unfavourable' }])).toEqual({
      gained: 0,
      lost: 1,
      even: 0,
      unavailable: 0,
    });
  });

  it('formats an explicit uneven deal note only when package sizes differ', () => {
    expect(formatUnevenDealNote(2, 1)).toBe(
      'Uneven deal (2 for 1): totals exclude open roster spot'
    );
    expect(formatUnevenDealNote(1, 3)).toBe(
      'Uneven deal (1 for 3): totals exclude open roster spot'
    );
    expect(formatUnevenDealNote(2, 2)).toBeNull();
    expect(formatUnevenDealNote(0, 1)).toBeNull();
  });

  it('computes the viewer pre-trade roster rank per category across all teams', () => {
    const teams = [
      {
        memberId: 'viewer',
        isViewer: true,
        players: [{ id: 'sendOne' }, { id: 'incomplete' }], // kicks 10, clangers 5, DE% 80
      },
      {
        memberId: 'team-2',
        isViewer: false,
        players: [{ id: 'sendTwo' }], // kicks 20, clangers 1, DE% 50
      },
      {
        memberId: 'team-3',
        isViewer: false,
        players: [{ id: 'receive' }], // kicks 16, clangers 0, DE% 70
      },
    ];

    const ranks = computeTeamCategoryRanks(teams, dataset);

    expect(ranks.kicks).toEqual({ rank: 3, totalTeams: 3, value: 10 });
    expect(ranks.clangers).toEqual({ rank: 3, totalTeams: 3, value: 5 });
    expect(ranks.disposalEffPct).toEqual({ rank: 1, totalTeams: 3, value: 80 });
  });

  it('formats ordinal ranks for English edge cases', () => {
    expect(formatOrdinalRank(1, 10)).toBe('1st of 10');
    expect(formatOrdinalRank(2, 10)).toBe('2nd of 10');
    expect(formatOrdinalRank(3, 10)).toBe('3rd of 10');
    expect(formatOrdinalRank(7, 10)).toBe('7th of 10');
    expect(formatOrdinalRank(11, 12)).toBe('11th of 12');
    expect(formatOrdinalRank(12, 12)).toBe('12th of 12');
    expect(formatOrdinalRank(13, 14)).toBe('13th of 14');
    expect(formatOrdinalRank(21, 24)).toBe('21st of 24');
  });
});
