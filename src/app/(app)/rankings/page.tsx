import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';

export const metadata: Metadata = { title: 'Rankings' };

import NineCategoryRankingsTable from '@/components/rankings/NineCategoryRankingsTable';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';

export const metadata: Metadata = { title: 'Player rankings | Statly' };

// Same five-minute freshness the rankings API advertises to the CDN.
const getDefaultRankings = unstable_cache(
  async () => getCategoryRankings({ season: await resolveCurrentStatsSeason() }),
  // v2: the nine real-data categories (camelCase keys, null for an unreported stat).
  ['rankings:default:current-season:v2'],
  { revalidate: 300 }
);

export default async function RankingsPage() {
  const { players } = await getDefaultRankings();

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <header className="mb-8">
        <h1 className="text-4xl font-bold text-foreground mb-3">Player Rankings</h1>
        <p className="text-lg text-muted-foreground">
          Player rankings across the nine league categories
        </p>

        {/* Legend */}
        <div className="mt-4 p-4 bg-muted">
          <h2 className="text-sm font-medium text-foreground mb-2">Stat strength legend</h2>
          <div className="flex flex-wrap gap-4 text-xs">
            <div className="flex items-center gap-1">
              <span className="px-2 py-1 rounded bg-success text-background">
                🔥 Elite (Z ≥ 2.0)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="px-2 py-1 rounded bg-success-soft text-success">
                ⭐ Excellent (Z ≥ 1.0)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="px-2 py-1 rounded bg-secondary text-secondary-foreground">
                📈 Above Avg (Z ≥ 0.5)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="px-2 py-1 rounded border border-border bg-card text-muted-foreground">
                ➖ Average (Z ≥ -0.5)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="px-2 py-1 rounded bg-warning-soft text-warning-text">
                📉 Below Avg (Z ≥ -1.0)
              </span>
            </div>
            <div className="flex items-center gap-1">
              <span className="px-2 py-1 rounded bg-destructive-soft text-destructive-text">
                ❌ Poor (Z &lt; -1.0)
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
      <NineCategoryRankingsTable players={players} />
    </div>
  );
}
