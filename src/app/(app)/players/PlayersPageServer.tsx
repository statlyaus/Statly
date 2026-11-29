import type { Player } from '@/types/players';
import { listPoolPlayers, listStatSeasons } from '@/server/players/playerPoolReadModel';
import PlayersPageClient from './PlayersPageClient';
import { logger } from '@/lib/logger';
import { unstable_cache } from 'next/cache';
import type { JSX } from 'react';
import Link from 'next/link';
import { buttonStyles } from '@/components/ui/controlStyles';

const cacheOptions = { revalidate: 300, tags: ['players', 'players:list'] };
const getCachedSeasons = unstable_cache(() => listStatSeasons(), ['players:seasons'], cacheOptions);
// unstable_cache keys each call on its arguments, so every season is cached apart.
const getCachedPlayers = unstable_cache(
  (season: number | null, playedOnly: boolean) => listPoolPlayers({ season, playedOnly }),
  ['players:list'],
  cacheOptions
);

/** The requested season when it has stored stats, otherwise the latest one that does. */
export function pickStatsSeason(requested: string | undefined, seasons: number[]): number | null {
  const season = Number(requested);
  return seasons.includes(season) ? season : (seasons[0] ?? null);
}

export default async function PlayersPageServer({
  season: requestedSeason,
}: {
  season?: string;
} = {}): Promise<JSX.Element> {
  let players: Player[] = [];
  let seasons: number[] = [];
  let season: number | null = null;
  try {
    seasons = await getCachedSeasons();
    season = pickStatsSeason(requestedSeason, seasons);
    // The latest season shows the live pool; a past season shows who played it, active or not.
    players = await getCachedPlayers(season, season !== null && season !== seasons[0]);
  } catch (err) {
    logger.error('Failed to fetch players', err);
    return (
      <div className="mx-auto max-w-3xl px-6 py-12">
        <div
          role="alert"
          aria-live="polite"
          className="border border-border bg-card p-6 text-card-foreground"
        >
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Player Data
          </p>
          <h1 className="mt-3 text-2xl font-bold text-foreground">Player data could not load.</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Try again, or sign in to access your league-specific player view if this data requires
            your Statly account.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/players" className={buttonStyles({ variant: 'primary' })}>
              Retry
            </Link>
            <Link href="/login" className={buttonStyles()}>
              Sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (players.length === 0) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-12">
        <section
          aria-live="polite"
          className="border border-border bg-card p-6 text-card-foreground"
        >
          <p className="text-sm font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Player Data
          </p>
          <h1 className="mt-3 text-2xl font-bold text-foreground">No players are available yet.</h1>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            Player data loaded successfully, but no player records were returned. Check back after
            the next data refresh or sign in for league-specific player tools.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/players" className={buttonStyles({ variant: 'primary' })}>
              Refresh
            </Link>
            <Link href="/dashboard" className={buttonStyles()}>
              Open dashboard
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return <PlayersPageClient players={players} seasons={seasons} season={season} />;
}
