import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

import { REQUIRED_CATEGORY_FIELDS } from '../../etl/normalizePlayerRow';
import { REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

type StatRow = {
  id: string;
  playerId: string | null;
  playerName: string;
  team: string;
  roundNumber: number;
  statsJson: Record<string, unknown> | null;
  player: { id: string; name: string; club: string; position: string } | null;
};

const mocks = vi.hoisted(() => ({
  rows: [] as StatRow[],
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    playerMatchStat: {
      findMany: async () => mocks.rows,
      findFirst: async () => ({ season: 2025 }),
    },
    playerSeasonStat: {
      findFirst: async () => null,
    },
  },
}));
vi.mock('next/cache', () => ({
  unstable_cache: (fn: () => unknown) => fn,
}));

import { getCategoryRankings, RANKING_ETL_KEY } from '@/server/rankings/getCategoryRankings';
import RankingsPage from '@/app/(app)/rankings/page';

function matchRow(
  id: string,
  playerName: string,
  team: string,
  stats: Record<string, number | null> | null,
  options: { roundNumber?: number; playerId?: string; position?: string } = {}
): StatRow {
  return {
    id,
    playerId: options.playerId ?? null,
    playerName,
    team,
    roundNumber: options.roundNumber ?? 1,
    statsJson: stats,
    player: options.playerId
      ? {
          id: options.playerId,
          name: playerName,
          club: team,
          position: options.position ?? 'MID',
        }
      : null,
  };
}

describe('getCategoryRankings', () => {
  beforeEach(() => {
    mocks.rows = [
      matchRow(
        'a2',
        'High Scorer',
        'Geelong',
        { goals: 3, tackles: 3 },
        { roundNumber: 2, playerId: 'p-high', position: 'FWD' }
      ),
      matchRow(
        'a1',
        'High Scorer',
        'Geelong',
        { goals: 4, tackles: 2 },
        { roundNumber: 1, playerId: 'p-high', position: 'FWD' }
      ),
      matchRow(
        'b1',
        'Low Scorer',
        'Sydney',
        { goals: 0, tackles: 1 },
        { roundNumber: 1, playerId: 'p-low', position: 'MID' }
      ),
    ];
  });

  it('aggregates match rows per canonical player and ranks by overall z-score', async () => {
    const result = await getCategoryRankings({ season: 2025 });

    expect(result.players.map((p) => [p.playerId, p.playerName, p.games, p.rank])).toEqual([
      ['p-high', 'High Scorer', 2, 1],
      ['p-low', 'Low Scorer', 1, 2],
    ]);
    expect(result.meta.totalPlayers).toBe(2);
  });

  it('slices true last-N games per player in descending round order', async () => {
    mocks.rows = [
      matchRow('a4', 'Streaky', 'Geelong', { goals: 5 }, { roundNumber: 4, playerId: 'p-streaky' }),
      matchRow('a3', 'Streaky', 'Geelong', { goals: 3 }, { roundNumber: 3, playerId: 'p-streaky' }),
      matchRow('a2', 'Streaky', 'Geelong', { goals: 1 }, { roundNumber: 2, playerId: 'p-streaky' }),
      matchRow('a1', 'Streaky', 'Geelong', { goals: 0 }, { roundNumber: 1, playerId: 'p-streaky' }),
    ];

    const result = await getCategoryRankings({ season: 2025, period: 'last2' });
    expect(result.players[0].games).toBe(2);
    expect(result.players[0].categories.goals.perGame).toBe(4);
  });

  it('makes no ownership claim: rankings rows are not league roster entries', async () => {
    const result = await getCategoryRankings({ season: 2025 });

    for (const player of result.players) expect(player).not.toHaveProperty('ownership');
    expect(result.meta).not.toHaveProperty('ownership');
  });

  it('ranks exactly the nine real-data league categories', async () => {
    const result = await getCategoryRankings({ season: 2025 });

    expect(Object.keys(result.players[0].categories)).toEqual([...REAL_DATA_NINE_CATEGORY_PRESET]);
    expect(Object.keys(result.meta.averages)).toEqual([...REAL_DATA_NINE_CATEGORY_PRESET]);
  });

  it('reads the ETL keys the ETL requires for the nine categories', () => {
    expect(Object.keys(RANKING_ETL_KEY)).toEqual([...REAL_DATA_NINE_CATEGORY_PRESET]);
    expect(Object.values(RANKING_ETL_KEY)).toEqual([...REQUIRED_CATEGORY_FIELDS]);
  });

  it('leaves an unreported stat missing and out of the league average', async () => {
    mocks.rows = [
      matchRow('a1', 'Reported', 'Geelong', { tackles: 6 }),
      matchRow('a2', 'Reported', 'Geelong', { tackles: 4 }),
      matchRow('b1', 'Unreported', 'Sydney', { goals: 1, tackles: null }),
    ];

    const result = await getCategoryRankings({ season: 2025 });
    const unreported = result.players.find((p) => p.playerName === 'Unreported')!;
    const reported = result.players.find((p) => p.playerName === 'Reported')!;

    expect(unreported.categories.tackles).toEqual({ perGame: null, zScore: null });
    expect(result.meta.averages.tackles).toBe(5);
    expect(result.meta.averages.intercepts).toBeNull();
    expect(result.meta.stdDevs.intercepts).toBeNull();
    expect(reported.categories.tackles.zScore).toBe(0);
  });

  it('shows the real per-game average, not the shrunk figure', async () => {
    mocks.rows = [
      matchRow('a1', 'One Game', 'Geelong', { goals: 5 }),
      matchRow('b1', 'Other', 'Sydney', { goals: 1 }),
      matchRow('b2', 'Other', 'Sydney', { goals: 1 }),
    ];

    const result = await getCategoryRankings({ season: 2025 });

    expect(result.players.find((p) => p.playerName === 'One Game')!.categories.goals.perGame).toBe(
      5
    );
  });

  it('skips rows without a statsJson object and players with no reported category', async () => {
    mocks.rows = [
      matchRow('a1', 'Legacy', 'Geelong', null),
      matchRow('a2', 'Half Legacy', 'Sydney', null),
      matchRow('a3', 'Half Legacy', 'Sydney', { goals: 2 }),
      matchRow('a4', 'All Null', 'Carlton', { goals: null }),
    ];

    const result = await getCategoryRankings({ season: 2025 });

    expect(result.players.map((p) => [p.playerName, p.games])).toEqual([['Half Legacy', 1]]);
  });

  it('inverts the z-score of a LOW_WINS category', async () => {
    const high = await getCategoryRankings({ season: 2025 });
    const low = await getCategoryRankings({
      season: 2025,
      categoryDirections: { goals: 'LOW_WINS', tackles: 'LOW_WINS' },
    });

    const highZ = high.players.find((p) => p.playerName === 'High Scorer')!.categories.goals
      .zScore!;
    const lowZ = low.players.find((p) => p.playerName === 'High Scorer')!.categories.goals.zScore!;
    expect(highZ).toBeGreaterThan(0);
    expect(lowZ).toBeCloseTo(-highZ);
    expect(low.players.map((p) => p.playerName)).toEqual(['Low Scorer', 'High Scorer']);
  });

  it('sorts a player missing the category last in either direction', async () => {
    mocks.rows = [
      matchRow('a1', 'Big', 'Geelong', { goals: 3, tackles: 1 }),
      matchRow('b1', 'Small', 'Sydney', { goals: 1, tackles: 1 }),
      matchRow('c1', 'Missing', 'Carlton', { tackles: 1 }),
    ];

    const desc = await getCategoryRankings({ season: 2025, sortBy: 'goals' });
    const asc = await getCategoryRankings({ season: 2025, sortBy: 'goals', sortDirection: 'asc' });

    expect(desc.players.map((p) => p.playerName)).toEqual(['Big', 'Small', 'Missing']);
    expect(asc.players.map((p) => p.playerName)).toEqual(['Small', 'Big', 'Missing']);
  });
});

describe('rankings page', () => {
  it('renders the ranked players in the first response', async () => {
    mocks.rows = [
      matchRow('a1', 'High Scorer', 'Geelong', { goals: 4, tackles: 2 }, { playerId: 'p-high' }),
    ];

    render(await RankingsPage());

    expect(screen.getByRole('heading', { name: 'Player rankings' })).toBeInTheDocument();
    expect(screen.getByText('High Scorer')).toBeInTheDocument();
  });
});
