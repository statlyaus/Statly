import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

import { REQUIRED_CATEGORY_FIELDS } from '../../etl/normalizePlayerRow';
import { categoryStatInputs, REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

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
  viewerUserId: null as string | null,
  memberships: [] as Array<{
    isActive: boolean;
    status: string;
    league: {
      id: string;
      name: string;
      categoriesJson: unknown;
      settings: { categoryDirectionsJson: unknown } | null;
    };
  }>,
}));

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserIdFromServerContext: async () => mocks.viewerUserId,
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueMember: {
      findMany: async () => mocks.memberships,
    },
    playerMatchStat: {
      findFirst: async () => ({ season: 2025 }),
    },
    // Answers as PostgreSQL would for these rows. The query itself is tested against a real database in
    // tests/integration/postgresAppReaders.test.ts. Its first values are pairs: the stored key, then the stat.
    $queryRaw: async (_sql: TemplateStringsArray, picked: { values: string[] }) =>
      mocks.rows.map((row) => ({
        playerId: row.player?.id ?? null,
        name: row.player?.name ?? row.playerName,
        club: row.player?.club ?? null,
        position: row.player?.position ?? null,
        rowPosition: null,
        team: row.team,
        stats:
          row.statsJson &&
          picked.values
            .filter((_, index) => index % 2 === 0)
            .map((key) => row.statsJson?.[key] ?? null),
      })),
    playerSeasonStat: {
      findFirst: async () => null,
    },
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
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
    expect(result.players[0].categories.goals?.perGame).toBe(4);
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

  it('maps every required ETL input for the default nine categories', () => {
    const requiredInputs = REAL_DATA_NINE_CATEGORY_PRESET.flatMap((cat) => categoryStatInputs(cat));
    const mapped = requiredInputs.map((stat) => RANKING_ETL_KEY[stat]);
    expect(mapped).toEqual([...REQUIRED_CATEGORY_FIELDS]);
  });

  it('keeps z-scores anchored to the full player pool when filtering by position', async () => {
    mocks.rows = [
      matchRow(
        'f1',
        'Key Forward',
        'Carlton',
        { goals: 4, tackles: 2 },
        { playerId: 'p-fwd', position: 'FWD' }
      ),
      matchRow(
        'm1',
        'Mid One',
        'Sydney',
        { goals: 1, tackles: 7 },
        { playerId: 'p-m1', position: 'MID' }
      ),
      matchRow(
        'm2',
        'Mid Two',
        'Geelong',
        { goals: 0, tackles: 6 },
        { playerId: 'p-m2', position: 'MID' }
      ),
    ];

    const all = await getCategoryRankings({ season: 2025 });
    const forwardsOnly = await getCategoryRankings({ season: 2025, position: 'FWD' });

    const fwdInAll = all.players.find((p) => p.playerId === 'p-fwd')!;
    const fwdInFiltered = forwardsOnly.players.find((p) => p.playerId === 'p-fwd')!;
    expect(forwardsOnly.players).toHaveLength(1);
    expect(fwdInFiltered.categories.goals?.zScore).toBeCloseTo(fwdInAll.categories.goals!.zScore!);
    expect(fwdInFiltered.overall).toBeCloseTo(fwdInAll.overall);
  });

  it('scores disposalEffPct by pooled season ratio and volume-weighted efficiency impact', async () => {
    mocks.rows = [
      // High-volume clean user: 25/30 = 83.3% (adds +4.0 extra effective disposals over 70% baseline)
      matchRow(
        'hv1',
        'High Volume Clean',
        'Collingwood',
        { effective_disposals: 25, disposals: 30 },
        { playerId: 'p-hv' }
      ),
      // Low-volume high-% outlier: 8/9 = 88.9% (adds only +1.7 extra effective disposals over 70% baseline)
      matchRow(
        'lv1',
        'Low Volume High Pct',
        'Geelong',
        { effective_disposals: 8, disposals: 9 },
        { playerId: 'p-lv' }
      ),
      // Inefficient high-volume butcher: 15/30 = 50.0%
      matchRow(
        'bad1',
        'Volume Butcher',
        'Richmond',
        { effective_disposals: 15, disposals: 30 },
        { playerId: 'p-bad' }
      ),
      // Zero-disposal player: DE% must stay null, not 0%
      matchRow(
        'zero1',
        'Zero Disposals',
        'Essendon',
        { goals: 1, effective_disposals: 0, disposals: 0 },
        { playerId: 'p-zero' }
      ),
    ];

    const result = await getCategoryRankings({ season: 2025 });
    const hv = result.players.find((p) => p.playerId === 'p-hv')!;
    const lv = result.players.find((p) => p.playerId === 'p-lv')!;
    const bad = result.players.find((p) => p.playerId === 'p-bad')!;
    const zero = result.players.find((p) => p.playerId === 'p-zero')!;

    expect(hv.categories.disposalEffPct?.perGame).toBeCloseTo(83.333, 2);
    expect(lv.categories.disposalEffPct?.perGame).toBeCloseTo(88.889, 2);
    expect(zero.categories.disposalEffPct).toEqual({ perGame: null, zScore: null });
    expect(hv.categories.disposalEffPct!.zScore!).toBeGreaterThan(
      lv.categories.disposalEffPct!.zScore!
    );
    expect(lv.categories.disposalEffPct!.zScore!).toBeGreaterThan(
      bad.categories.disposalEffPct!.zScore!
    );
  });

  it('supports custom league categories including hitouts and LOW_WINS turnovers', async () => {
    mocks.rows = [
      matchRow(
        'r1',
        'Clean Ruck',
        'Melbourne',
        { goals: 1, hit_outs: 40, turnovers: 1 },
        { playerId: 'p-ruck', position: 'RUC' }
      ),
      matchRow(
        'm1',
        'Messy Mid',
        'Carlton',
        { goals: 1, hit_outs: 0, turnovers: 8 },
        { playerId: 'p-mid', position: 'MID' }
      ),
    ];

    const result = await getCategoryRankings({
      season: 2025,
      categories: ['goals', 'hitouts', 'turnovers'],
      categoryDirections: { turnovers: 'LOW_WINS' },
    });

    expect(Object.keys(result.players[0].categories)).toEqual(['goals', 'hitouts', 'turnovers']);
    expect(result.players[0].playerId).toBe('p-ruck');
    expect(result.players[0].categories.turnovers!.zScore!).toBeGreaterThan(0);
    expect(result.players[1].categories.turnovers!.zScore!).toBeLessThan(0);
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
    expect(reported.categories.tackles?.zScore).toBe(0);
  });

  it('shows the real per-game average, not the shrunk figure', async () => {
    mocks.rows = [
      matchRow('a1', 'One Game', 'Geelong', { goals: 5 }),
      matchRow('b1', 'Other', 'Sydney', { goals: 1 }),
      matchRow('b2', 'Other', 'Sydney', { goals: 1 }),
    ];

    const result = await getCategoryRankings({ season: 2025 });

    expect(result.players.find((p) => p.playerName === 'One Game')!.categories.goals?.perGame).toBe(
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

    const highZ = high.players.find((p) => p.playerName === 'High Scorer')!.categories.goals!
      .zScore!;
    const lowZ = low.players.find((p) => p.playerName === 'High Scorer')!.categories.goals!.zScore!;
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
  beforeEach(() => {
    mocks.viewerUserId = null;
    mocks.memberships = [];
  });

  it('renders the ranked players in the first response', async () => {
    mocks.rows = [
      matchRow('a1', 'High Scorer', 'Geelong', { goals: 4, tackles: 2 }, { playerId: 'p-high' }),
    ];

    render(await RankingsPage());

    expect(screen.getByRole('heading', { name: 'Player rankings' })).toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('High Scorer')).toBeInTheDocument();
    expect(screen.queryByLabelText('League categories')).not.toBeInTheDocument();
  });

  it('passes the selected recency window and applies signed-in member league categories', async () => {
    mocks.viewerUserId = 'user_1';
    mocks.memberships = [
      {
        isActive: true,
        status: 'ACTIVE',
        league: {
          id: 'lg_custom',
          name: 'Ruck & Roll',
          categoriesJson: ['goals', 'hitouts', 'turnovers'],
          settings: { categoryDirectionsJson: { turnovers: 'LOW_WINS' } },
        },
      },
    ];
    mocks.rows = [
      matchRow(
        'r4',
        'Clean Ruck',
        'Melbourne',
        { goals: 1, hit_outs: 40, turnovers: 1 },
        { roundNumber: 4, playerId: 'p-ruck', position: 'RUC' }
      ),
      matchRow(
        'm4',
        'Messy Mid',
        'Carlton',
        { goals: 1, hit_outs: 0, turnovers: 8 },
        { roundNumber: 4, playerId: 'p-mid', position: 'MID' }
      ),
    ];

    render(
      await RankingsPage({
        searchParams: Promise.resolve({ period: 'last3', league: 'lg_custom' }),
      })
    );

    expect((screen.getByLabelText('Window') as HTMLSelectElement).value).toBe('last3');
    expect((screen.getByLabelText('League categories') as HTMLSelectElement).value).toBe(
      'lg_custom'
    );
    expect(
      screen.getByText(
        /^Last 3 games of each player’s \d{4} season, ranked by total Z-score across the Ruck & Roll categories\./u
      )
    ).toBeInTheDocument();
    expect(screen.getAllByTitle('Hitouts').length).toBeGreaterThan(0);
    expect(screen.getByTitle('Turnovers (lower is better)')).toBeInTheDocument();
  });
});
