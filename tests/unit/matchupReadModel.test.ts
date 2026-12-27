import { describe, expect, it } from 'vitest';

import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  aggregateFinalizedCategoryTotals,
  buildPlayerContributions,
  mirrorCategoryRows,
  parseStoredCategoryRows,
  resolveCurrentCompetitionRound,
  resolveRoundPlayerAvailability,
  toMatchupStatusFromRoundStatus,
} from '@/server/leagues/matchupReadModel';
import { normalizeLiveStatRows } from '@/server/leagues/liveStatsAdapter';

function readRepoFile(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

describe('matchupReadModel helpers', () => {
  it('keeps a stored unavailable category value (DE% for a team with no disposals) as null', () => {
    expect(
      parseStoredCategoryRows([
        {
          category: 'disposalEffPct',
          homeValue: null,
          awayValue: 72.5,
          direction: 'HIGH_WINS',
          winner: 'draw',
        },
        { category: 'goals', homeValue: 'x', direction: 'HIGH_WINS', winner: 'home' },
      ])
    ).toEqual([
      {
        category: 'disposalEffPct',
        homeValue: null,
        awayValue: 72.5,
        direction: 'HIGH_WINS',
        winner: 'draw',
      },
      { category: 'goals', homeValue: 0, awayValue: 0, direction: 'HIGH_WINS', winner: 'home' },
    ]);
  });

  it('derives matchup status from live/final round status', () => {
    expect(toMatchupStatusFromRoundStatus({ anyLive: true, allFinal: false })).toBe('LIVE');
    expect(toMatchupStatusFromRoundStatus({ anyLive: false, allFinal: true })).toBe('FINAL');
    expect(toMatchupStatusFromRoundStatus({ anyLive: false, allFinal: false })).toBe('SCHEDULED');
  });

  it('chooses the latest eligible started round when prior rounds have no end time', () => {
    const now = new Date('2026-07-16T12:00:00.000Z');
    const rounds = [
      {
        round: 1,
        status: 'SCHEDULED',
        startsAt: new Date('2026-07-01T12:00:00.000Z'),
        endsAt: null,
      },
      {
        round: 2,
        status: 'SCHEDULED',
        startsAt: new Date('2026-07-10T12:00:00.000Z'),
        endsAt: null,
      },
      {
        round: 3,
        status: 'SCHEDULED',
        startsAt: new Date('2026-07-20T12:00:00.000Z'),
        endsAt: null,
      },
    ];

    expect(resolveCurrentCompetitionRound(rounds, now)?.round).toBe(2);
  });

  it('aggregates the selected category stat total for home and away member score rows', () => {
    const totals = aggregateFinalizedCategoryTotals(
      [
        {
          memberId: 'home-member',
          categoriesJson: [
            {
              category: 'goals',
              homeValue: 12,
              awayValue: 8,
              direction: 'HIGH_WINS',
              winner: 'home',
            },
            {
              category: 'tackles',
              homeValue: 99,
              awayValue: 1,
              direction: 'HIGH_WINS',
              winner: 'home',
            },
          ],
        },
        {
          memberId: 'away-member',
          categoriesJson: [
            {
              category: 'goals',
              homeValue: 8,
              awayValue: 12,
              direction: 'HIGH_WINS',
              winner: 'away',
            },
            {
              category: 'tackles',
              homeValue: 1,
              awayValue: 99,
              direction: 'HIGH_WINS',
              winner: 'away',
            },
          ],
        },
        {
          memberId: 'home-member',
          categoriesJson: [
            {
              category: 'goals',
              homeValue: 5,
              awayValue: 7,
              direction: 'HIGH_WINS',
              winner: 'away',
            },
          ],
        },
      ],
      'goals'
    );

    expect([...totals.entries()]).toEqual([
      ['home-member', 17],
      ['away-member', 8],
    ]);
  });

  // Owner decision 2026-11-11: a season DE% is season effective disposals / season disposals,
  // never a sum or a mean of the round percentages.
  describe('season disposal efficiency', () => {
    const deRow = (homeValue: number | null, numerator?: number, denominator?: number) => ({
      memberId: 'm',
      categoriesJson: [
        {
          category: 'disposalEffPct',
          homeValue,
          awayValue: 0,
          ...(numerator === undefined ? {} : { homeRatio: { numerator, denominator } }),
          direction: 'HIGH_WINS',
          winner: 'draw',
        },
      ],
    });

    it('pools effective disposals over disposals across rounds of different volume', () => {
      const totals = aggregateFinalizedCategoryTotals(
        [
          { ...deRow(90, 18, 20), memberId: 'a' },
          { ...deRow(50, 30, 60), memberId: 'a' },
        ],
        'disposalEffPct'
      );

      // 48 / 80 = 60%, not 140 (sum of round DE%) or 70 (mean of round DE%).
      expect(totals.get('a')).toBe(60);
    });

    it('has no season DE% for a team with no season disposals', () => {
      const totals = aggregateFinalizedCategoryTotals(
        [
          { ...deRow(null, 0, 0), memberId: 'a' },
          { ...deRow(null, 0, 0), memberId: 'a' },
        ],
        'disposalEffPct'
      );

      expect(totals.has('a')).toBe(true);
      expect(totals.get('a')).toBeNull();
    });

    it('skips a round stored without its effective disposals and disposals', () => {
      const totals = aggregateFinalizedCategoryTotals(
        [
          { ...deRow(90), memberId: 'a' },
          { ...deRow(50, 30, 60), memberId: 'a' },
          { ...deRow(80), memberId: 'b' },
        ],
        'disposalEffPct'
      );

      expect(totals.get('a')).toBe(50);
      expect(totals.get('b')).toBeNull();
    });

    it('reads stored ratio parts and drops malformed ones', () => {
      const [row] = parseStoredCategoryRows([
        {
          category: 'disposalEffPct',
          homeValue: 75,
          awayValue: null,
          homeRatio: { numerator: 15, denominator: 20 },
          awayRatio: { numerator: 'x', denominator: 0 },
          direction: 'HIGH_WINS',
          winner: 'draw',
        },
      ]);

      expect(row.homeRatio).toEqual({ numerator: 15, denominator: 20 });
      expect(row.awayRatio).toBeUndefined();
    });

    it("mirrors a matchup's rows for the away member, ratio parts included", () => {
      expect(
        mirrorCategoryRows([
          {
            category: 'disposalEffPct',
            homeValue: 75,
            awayValue: null,
            homeRatio: { numerator: 15, denominator: 20 },
            awayRatio: { numerator: 0, denominator: 0 },
            direction: 'HIGH_WINS',
            winner: 'draw',
          },
          { category: 'goals', homeValue: 3, awayValue: 1, direction: 'HIGH_WINS', winner: 'home' },
        ])
      ).toEqual([
        {
          category: 'disposalEffPct',
          homeValue: null,
          awayValue: 75,
          homeRatio: { numerator: 0, denominator: 0 },
          awayRatio: { numerator: 15, denominator: 20 },
          direction: 'HIGH_WINS',
          winner: 'draw',
        },
        { category: 'goals', homeValue: 1, awayValue: 3, direction: 'HIGH_WINS', winner: 'away' },
      ]);
    });
  });

  it('distinguishes confirmed zero-minute players from players on a club bye', () => {
    const matches = [
      {
        match_uid: 'match-1',
        home_team: 'GWS Giants',
        away_team: 'Collingwood',
        status: 'final',
        confirmed_bye_teams: ['Richmond Tigers'],
      },
    ];
    const stats = normalizeLiveStatRows(
      [
        {
          match_uid: 'match-1',
          player_uid: 'did-not-play',
          round_number: 8,
          stats: { minutes: 0, goals: 0 },
        },
        {
          match_uid: 'match-1',
          player_uid: 'played',
          round_number: 8,
          stats: { minutes: 80, goals: 1 },
        },
      ],
      matches
    );
    const availability = resolveRoundPlayerAvailability({
      stats,
      matches,
      expectedPlayers: [
        { playerId: 'did-not-play', club: 'GWS' },
        { playerId: 'played', club: 'Collingwood' },
        { playerId: 'club-bye', club: 'Richmond' },
      ],
    });

    expect([...availability.nonPlayingReasonByPlayerId.entries()]).toEqual([
      ['did-not-play', 'DID_NOT_PLAY'],
      ['club-bye', 'CLUB_BYE'],
    ]);
    expect(availability.totalsByPlayerId.get('club-bye')).toEqual({});
  });

  it('does not infer a club bye from absence in a partial fixture feed', () => {
    const availability = resolveRoundPlayerAvailability({
      stats: [],
      matches: [{ home_team: 'GWS', away_team: 'Collingwood', status: 'final' }],
      expectedPlayers: [{ playerId: 'richmond-player', club: 'Richmond' }],
    });

    expect(availability.nonPlayingReasonByPlayerId.size).toBe(0);
    expect(availability.totalsByPlayerId.has('richmond-player')).toBe(false);
  });

  it('keeps Match Centre reads fixture-backed and category-score normalized', () => {
    const readModel = readRepoFile('src/server/leagues/matchupReadModel.ts');

    expect(REAL_DATA_NINE_CATEGORY_PRESET).toHaveLength(9);
    expect(readModel).toContain('LeagueMatchupCategoryRow');
    expect(readModel).toContain('LeagueMatchupPlayerContribution');
    expect(readModel).toContain('availableRounds');
    expect(readModel).toContain('buildCategoryRows');
    expect(readModel).toContain('buildPlayerContributions');
    expect(readModel).toContain('FANTASY_CATEGORIES');
    expect(readModel).toContain('userId: string');
    expect(readModel).toContain('viewerMember');
    expect(readModel).toContain('isViewerMatchup');
    expect(readModel).toContain("lineupPlayer.slot !== 'BENCH'");
    expect(readModel).not.toContain('generateLeagueFixtures');
    expect(readModel).toContain('resolveAflRoundForScoring');
    expect(readModel).toContain('categoryRows: buildCategoryRows');
  });
});

describe('matchup player rows', () => {
  it('says who an automatic substitution brought in and took out', () => {
    const row = (playerId: string, name: string, slot: string) => ({
      playerId,
      slot,
      slotIndex: 0,
      player: { name, position: 'MID' },
    });
    const rows = buildPlayerContributions({
      lineup: {
        players: [
          row('in', 'Sam', 'MID'),
          row('out', 'Zach', 'INTERCHANGE'),
          row('x', 'Max', 'FWD'),
        ],
        autosubs: [{ outgoingPlayerId: 'out', replacementPlayerId: 'in' }],
      },
      categories: ['goals'],
      totalsByPlayerId: new Map(),
    });

    expect(rows.map(({ playerId, autosub }) => [playerId, autosub])).toEqual([
      ['in', { came: 'IN', otherPlayerName: 'Zach' }],
      ['x', undefined],
      ['out', { came: 'OUT', otherPlayerName: 'Sam' }],
    ]);
  });

  it('keeps a stat the provider did not report as null, not 0', () => {
    const [row] = buildPlayerContributions({
      lineup: {
        players: [
          { playerId: 'p1', slot: 'MID', slotIndex: 0, player: { name: 'A', position: 'MID' } },
        ],
      },
      categories: ['goals', 'tackles'],
      totalsByPlayerId: new Map([['p1', { goals: 0 }]]),
    });

    expect(row.categories).toEqual([
      expect.objectContaining({ category: 'goals', value: 0 }),
      expect.objectContaining({ category: 'tackles', value: null }),
    ]);
  });
});
