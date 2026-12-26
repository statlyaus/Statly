import { describe, expect, it } from 'vitest';

import {
  buildAvailableDraftPlayer,
  buildDraftPlayerStatsLookup,
  calculateStatlyZScores,
  type StatlyZPlayerInput,
} from '@/server/draft/readModels/draftPlayerReadModel';
import { toSeasonStatSource } from '@/server/players/playerPoolReadModel';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

const categories = ['goals', 'tackles', 'inside50s'] satisfies FantasyCategoryKey[];

const players: StatlyZPlayerInput[] = [
  { id: 'p1', stats: { goals: 3, tackles: 8, inside50s: 4 } },
  { id: 'p2', stats: { goals: 1, tackles: 4, inside50s: 2 } },
  { id: 'p3', stats: { goals: 2, tackles: 6, inside50s: 3 } },
];

describe('calculateStatlyZScores', () => {
  it('sums z scores across the league selected categories', () => {
    const scores = calculateStatlyZScores(players, categories);

    expect(scores.get('p1')?.score).toBeGreaterThan(0);
    expect(scores.get('p2')?.score).toBeLessThan(0);
    expect(scores.get('p3')?.score).toBe(0);
    expect(scores.get('p1')?.breakdown.map((entry) => entry.category)).toEqual(categories);
  });

  it('does not assume a fixed nine category set', () => {
    const scores = calculateStatlyZScores(players, ['goals']);

    expect(scores.get('p1')?.breakdown).toHaveLength(1);
    expect(scores.get('p1')?.breakdown[0]).toMatchObject({ category: 'goals' });
  });

  it('reports missing selected categories without inflating the score', () => {
    const scores = calculateStatlyZScores(
      [{ id: 'p1', stats: { goals: 3 } }],
      ['goals', 'tackles']
    );

    expect(scores.get('p1')?.missingCategories).toEqual(['tackles']);
    expect(scores.get('p1')?.score).toBe(0);
  });

  it('lowers the score of the higher value in a LOW_WINS category and keeps the raw value', () => {
    const scores = calculateStatlyZScores(
      [
        { id: 'clean', stats: { goals: 1, turnovers: 2 } },
        { id: 'loose', stats: { goals: 1, turnovers: 6 } },
      ],
      ['goals', 'turnovers'],
      { goals: 'HIGH_WINS', turnovers: 'LOW_WINS' }
    );

    expect(scores.get('clean')?.score).toBe(1);
    expect(scores.get('clean')?.breakdown[1]).toMatchObject({
      category: 'turnovers',
      value: 2,
      zScore: 1,
    });
    expect(scores.get('loose')?.score).toBe(-1);
    expect(scores.get('loose')?.breakdown[1]).toMatchObject({
      category: 'turnovers',
      value: 6,
      zScore: -1,
    });
  });

  it('applies the league direction to any category, so a LOW_WINS goals league ranks fewer goals higher', () => {
    const scores = calculateStatlyZScores(players, categories, { goals: 'LOW_WINS' });

    const p1 = scores.get('p1');
    const p2 = scores.get('p2');
    expect(p1?.breakdown[0]).toMatchObject({ category: 'goals', value: 3 });
    expect(p1?.breakdown[0]?.zScore).toBeLessThan(0);
    expect(p2?.breakdown[0]?.zScore).toBeGreaterThan(0);
    // goals flips sign, tackles and inside 50s stay HIGH_WINS.
    const highWins = calculateStatlyZScores(players, categories);
    expect(p1?.breakdown[0]?.zScore).toBe(-(highWins.get('p1')?.breakdown[0]?.zScore ?? 0));
    expect(p1?.breakdown.slice(1)).toEqual(highWins.get('p1')?.breakdown.slice(1));
    expect(p1?.score).toBeLessThan(highWins.get('p1')?.score ?? 0);
    expect(p1?.score).toBeCloseTo(
      p1?.breakdown.reduce((total, entry) => total + entry.zScore, 0) ?? NaN,
      1
    );
  });

  it('treats every category as HIGH_WINS when the league stores no direction', () => {
    const scores = calculateStatlyZScores(
      [
        { id: 'few', stats: { turnovers: 2 } },
        { id: 'many', stats: { turnovers: 6 } },
      ],
      ['turnovers']
    );

    expect(scores.get('few')?.score).toBe(-1);
    expect(scores.get('many')?.score).toBe(1);
  });

  it("gives a draft player only the stats stored under its own id, never a namesake's", () => {
    const seasonStats = (id: string, team: string, goals: number) => ({
      id,
      name: 'Max King',
      team,
      position: 'FWD',
      games: 10,
      statsSeason: 2025,
      availableStatSeasons: [2025],
      stats: { goals },
      statsBySeason: {
        '2025': {
          games: 10,
          dataThrough: '2025-07-18',
          stats: { goals },
          basisByStat: { goals: 'TOTAL' as const },
        },
      },
    });
    const lookup = buildDraftPlayerStatsLookup(
      [seasonStats('stk-max-king', 'St Kilda', 10), seasonStats('syd-max-king', 'Sydney', 20)],
      { season: 2025 }
    );

    const own = buildAvailableDraftPlayer(
      { id: 'stk-max-king', name: 'Max King', club: 'St Kilda', position: 'FWD' },
      lookup
    );
    const namesake = buildAvailableDraftPlayer(
      { id: 'draft-77', name: 'Max King', club: 'St Kilda', position: 'FWD' },
      lookup
    );

    expect(own.stats?.goals).toBe(1);
    expect(namesake.stats).toBeUndefined();
  });

  it('projects season match-log totals into per-game averages for the selected season', () => {
    const lookup = buildDraftPlayerStatsLookup(
      [
        {
          id: 'tyson-stengle-geelong',
          name: 'Tyson Stengle',
          team: 'Geelong',
          position: 'MID',
          games: 16,
          statsSeason: 2025,
          availableStatSeasons: [2025],
          stats: { goals: 22, marks: 43, tackles: 54, hitouts: 0 },
          statsBySeason: {
            '2025': {
              games: 16,
              dataThrough: '2025-07-18',
              stats: { goals: 22, marks: 43, tackles: 54, hitouts: 0 },
              basisByStat: {
                goals: 'TOTAL',
                marks: 'TOTAL',
                tackles: 'TOTAL',
                hitouts: 'TOTAL',
              },
            },
          },
        },
      ],
      { season: 2025 }
    );

    const player = buildAvailableDraftPlayer(
      { id: 'tyson-stengle-geelong', name: 'Tyson Stengle', club: 'Geelong', position: 'MID' },
      lookup
    );

    expect(player.gamesPlayed).toBe(16);
    expect(player.statsSeason).toBe(2025);
    expect(player.stats?.goals).toBe(1.4);
    expect(player.stats?.marks).toBe(2.7);
    expect(player.stats?.tackles).toBe(3.4);
  });
  it('scores disposal efficiency by volume, as Rankings does', () => {
    const season = (id: string, effectiveDisposals: number, disposals: number) => ({
      id,
      name: id,
      team: 'Carlton',
      position: 'MID',
      stats: {},
      statsBySeason: {
        '2026': toSeasonStatSource({
          season: 2026,
          games: 10,
          totalsJson: { effective_disposals: effectiveDisposals, disposals },
          gamesByStatJson: { effective_disposals: 10, disposals: 10 },
        }),
      },
    });
    const source = [season('few', 27, 30), season('many', 240, 300), season('loose', 120, 200)];
    const lookup = buildDraftPlayerStatsLookup(source, { season: 2026 });
    const scores = calculateStatlyZScores(
      source.map(({ id, name, team, position }) =>
        buildAvailableDraftPlayer({ id, name, position, club: team }, lookup)
      ),
      ['disposalEffPct']
    );

    // 90% of 3 a game helps a team's DE% less than 80% of 30.
    expect(scores.get('few')?.breakdown[0].value).toBe(90);
    expect(scores.get('many')?.breakdown[0].value).toBe(80);
    expect(scores.get('many')?.score).toBeGreaterThan(scores.get('few')?.score ?? NaN);
    expect(scores.get('few')?.score).toBeGreaterThan(scores.get('loose')?.score ?? NaN);
  });
});
