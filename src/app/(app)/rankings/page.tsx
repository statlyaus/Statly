import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import { ArrowDown, Flame, Minus, Star, TrendingDown, TrendingUp } from 'lucide-react';

export const metadata: Metadata = { title: 'Rankings' };

import NineCategoryRankingsTable from '@/components/rankings/NineCategoryRankingsTable';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { listStatSeasons } from '@/server/players/playerPoolReadModel';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';

// Same five-minute freshness the rankings API advertises to the CDN.
const getCachedRankingsSeasons = unstable_cache(
  () => listStatSeasons().catch(() => [] as number[]),
  ['rankings:seasons'],
  {
    revalidate: 300,
  }
);

const getSeasonRankings = unstable_cache(
  async (season: number) => getCategoryRankings({ season }),
  // v2: the nine real-data categories (camelCase keys, null for an unreported stat).
  ['rankings:by-season:v2'],
  { revalidate: 300 }
);

export default async function RankingsPage({
  searchParams,
}: {
  searchParams?: Promise<{ season?: string }>;
} = {}) {
  const query = searchParams ? await searchParams : {};
  const [seasons, defaultSeason] = await Promise.all([
    getCachedRankingsSeasons(),
    resolveCurrentStatsSeason(),
  ]);
  const requestedSeason = Number(query.season);
  const season = seasons.includes(requestedSeason)
    ? requestedSeason
    : (seasons[0] ?? defaultSeason);
  const { players } = await getSeasonRankings(season);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <header className="mb-8">
        <h1 className="text-4xl font-bold text-foreground mb-3">Player rankings</h1>
        <p className="text-lg text-muted-foreground">
          Player rankings across the nine league categories
        </p>

        {/* Legend */}
        <div className="mt-4 p-4 bg-muted">
          <h2 className="text-sm font-medium text-foreground mb-2">Stat strength legend</h2>
          <div className="flex flex-wrap gap-4 text-xs">
            <div className="flex items-center gap-1">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-success text-background">
                <Flame aria-hidden="true" className="size-3.5" />
                Elite (Z ≥ 2.0)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-success-soft text-success">
                <Star aria-hidden="true" className="size-3.5" />
                Excellent (Z ≥ 1.0)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-secondary text-secondary-foreground">
                <TrendingUp aria-hidden="true" className="size-3.5" />
                Above average (Z ≥ 0.5)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border bg-card text-muted-foreground">
                <Minus aria-hidden="true" className="size-3.5" />
                Average (Z ≥ -0.5)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-warning-soft text-warning-text">
                <TrendingDown aria-hidden="true" className="size-3.5" />
                Below average (Z ≥ -1.0)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded border border-foreground bg-card text-foreground">
                <ArrowDown aria-hidden="true" className="size-3.5" />
                Poor (Z &lt; -1.0)
              </span>
            </div>
          </div>
          <p className="text-xs text-muted-foreground mt-2">
            Numbers show per-game averages over the games that reported the stat; a dash means the
            stat was not reported. Icons and colours indicate strength relative to league average
            (Z-score), adjusted for how many games the player has played.
          </p>
        </div>
      </header>

      {/* Rankings table */}
      <NineCategoryRankingsTable players={players} seasons={seasons} season={season} />
    </div>
  );
}
