import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { redirect } from 'next/navigation';

import PracticeDraftWorkspace from '@/components/draft/PracticeDraftWorkspace';
import {
  PRACTICE_NINE_CATEGORIES,
  type PracticeCategoryKey,
  type PracticeDraftPlayer,
  type PracticeDraftPlayerStats,
} from '@/lib/draft/practiceDraftEngine';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { listPoolPlayers, listStatSeasons } from '@/server/players/playerPoolReadModel';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';

export const metadata: Metadata = {
  title: 'Practice Draft vs Bots',
};

export const dynamic = 'force-dynamic';

function perGameFromPoolStats(
  stats: Record<string, number> | undefined,
  games: number,
  key: string
): number | null {
  if (!stats || games <= 0) return null;
  const total = stats[key];
  if (typeof total !== 'number' || !Number.isFinite(total)) return null;
  return total / games;
}

const loadPracticeDraftPool = unstable_cache(
  async (): Promise<{ players: PracticeDraftPlayer[]; statsSeason: number | null }> => {
    const [seasons, defaultSeason] = await Promise.all([
      listStatSeasons().catch(() => [] as number[]),
      resolveCurrentStatsSeason(),
    ]);
    const statsSeason = seasons[0] ?? defaultSeason ?? null;

    const [poolPlayers, rankingsResponse] = await Promise.all([
      listPoolPlayers({ season: statsSeason }),
      statsSeason !== null
        ? getCategoryRankings({ season: statsSeason }).catch(() => ({ players: [] }))
        : Promise.resolve({ players: [] }),
    ]);

    const rankingById = new Map(
      rankingsResponse.players.map((entry) => [entry.playerId, entry] as const)
    );

    const merged = poolPlayers.map((player) => {
      const ranked = rankingById.get(player.id);
      const games = ranked?.games ?? player.games ?? 0;
      const stats = player.stats as Record<string, number> | undefined;
      const perGame: PracticeDraftPlayerStats = {
        disposals: perGameFromPoolStats(stats, games, 'disposals'),
        goals: ranked?.categories.goals.perGame ?? perGameFromPoolStats(stats, games, 'goals'),
        tackles:
          ranked?.categories.tackles.perGame ?? perGameFromPoolStats(stats, games, 'tackles'),
        marks: perGameFromPoolStats(stats, games, 'marks'),
        hitouts: perGameFromPoolStats(stats, games, 'hitouts'),
        inside50s:
          ranked?.categories.inside50s.perGame ?? perGameFromPoolStats(stats, games, 'inside50s'),
        intercepts:
          ranked?.categories.intercepts.perGame ?? perGameFromPoolStats(stats, games, 'intercepts'),
        contestedMarks:
          ranked?.categories.contestedMarks.perGame ??
          perGameFromPoolStats(stats, games, 'contestedMarks'),
        rebound50s:
          ranked?.categories.rebound50s.perGame ?? perGameFromPoolStats(stats, games, 'rebound50s'),
        contestedPossessions:
          ranked?.categories.contestedPossessions.perGame ??
          perGameFromPoolStats(stats, games, 'contestedPossessions'),
        effectiveDisposals:
          ranked?.categories.effectiveDisposals.perGame ??
          perGameFromPoolStats(stats, games, 'effectiveDisposals'),
        scoreInvolvements:
          ranked?.categories.scoreInvolvements.perGame ??
          perGameFromPoolStats(stats, games, 'scoreInvolvements'),
      };

      const categoryZ: Partial<Record<PracticeCategoryKey, number | null>> = ranked
        ? Object.fromEntries(
            PRACTICE_NINE_CATEGORIES.map((cat) => [cat.key, ranked.categories[cat.key].zScore])
          )
        : {};

      return {
        id: player.id,
        name: player.name,
        club: player.team ?? '',
        position: player.position ?? '',
        games,
        overall: ranked ? ranked.overall : null,
        rankSort: ranked ? ranked.rank : Number.MAX_SAFE_INTEGER,
        perGame,
        categoryZ,
      };
    });

    merged.sort((a, b) => a.rankSort - b.rankSort || a.name.localeCompare(b.name));

    const players: PracticeDraftPlayer[] = merged.map((entry, index) => ({
      id: entry.id,
      name: entry.name,
      club: entry.club,
      position: entry.position,
      games: entry.games,
      overall: entry.overall,
      rank: index + 1,
      perGame: entry.perGame,
      categoryZ: entry.categoryZ,
    }));

    return { players, statsSeason };
  },
  ['practice-draft:pool:v3'],
  { revalidate: 300 }
);

export default async function PracticeDraftPage() {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(`/login?next=${encodeURIComponent('/drafts/practice')}`);

  const { players, statsSeason } = await loadPracticeDraftPool();

  return <PracticeDraftWorkspace players={players} statsSeason={statsSeason} />;
}
