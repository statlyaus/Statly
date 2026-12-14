import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { redirect } from 'next/navigation';

import PracticeDraftWorkspace from '@/components/draft/PracticeDraftWorkspace';
import type { PracticeDraftPlayer } from '@/lib/draft/practiceDraftEngine';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { listPoolPlayers, listStatSeasons } from '@/server/players/playerPoolReadModel';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';

export const metadata: Metadata = {
  title: 'Practice Draft vs Bots',
};

export const dynamic = 'force-dynamic';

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
      return {
        id: player.id,
        name: player.name,
        club: player.team ?? '',
        position: player.position ?? '',
        games: ranked?.games ?? player.games ?? 0,
        overall: ranked ? ranked.overall : null,
        rankSort: ranked ? ranked.rank : Number.MAX_SAFE_INTEGER,
      };
    });

    merged.sort(
      (a, b) => a.rankSort - b.rankSort || a.name.localeCompare(b.name)
    );

    const players: PracticeDraftPlayer[] = merged.map((entry, index) => ({
      id: entry.id,
      name: entry.name,
      club: entry.club,
      position: entry.position,
      games: entry.games,
      overall: entry.overall,
      rank: index + 1,
    }));

    return { players, statsSeason };
  },
  ['practice-draft:pool:v1'],
  { revalidate: 300 }
);

export default async function PracticeDraftPage() {
  const userId = await getAuthenticatedUserIdFromServerContext();
  if (!userId) redirect(`/login?next=${encodeURIComponent('/drafts/practice')}`);

  const { players, statsSeason } = await loadPracticeDraftPool();

  return <PracticeDraftWorkspace players={players} statsSeason={statsSeason} />;
}
