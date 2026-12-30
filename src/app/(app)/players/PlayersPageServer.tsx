import { listPoolPlayers, listStatSeasons } from '@/server/players/playerPoolReadModel';
import PlayersPageClient from './PlayersPageClient';
import {
  PLAYERS_CATEGORY_COLUMNS,
  toPlayersPageRow,
  type PlayersPageLeague,
  type PlayersPageRow,
} from './playersPageHelpers';
import { logger } from '@/lib/logger';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { chooseMemberLeague } from '@/server/leagues/chooseMemberLeague';
import { loadMemberLeagueOptions } from '@/server/leagues/memberLeagueOptions';
import { loadLeagueOwnership } from '@/server/players/leaguePlayers';
import { unstable_cache } from 'next/cache';
import type { JSX } from 'react';
import Link from 'next/link';
import { buttonStyles } from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';

const cacheOptions = { revalidate: 300, tags: ['players', 'players:list'] };
const getCachedSeasons = unstable_cache(() => listStatSeasons(), ['players:seasons'], cacheOptions);
// unstable_cache keys each call on its arguments, so every season is cached apart.
const getCachedPlayers = unstable_cache(
  async (season: number | null, playedOnly: boolean) =>
    (await listPoolPlayers({ season, playedOnly })).map(toPlayersPageRow),
  // A row lists its averages in column order, so a change of columns must not read old rows.
  ['players:rows', ...PLAYERS_CATEGORY_COLUMNS.map(({ key }) => key)],
  cacheOptions
);

/** The requested season when it has stored stats, otherwise the latest one that does. */
export function pickStatsSeason(requested: string | undefined, seasons: number[]): number | null {
  const season = Number(requested);
  return seasons.includes(season) ? season : (seasons[0] ?? null);
}

/**
 * Who has each player in the league the viewer asked for or last opened, chosen only from their own.
 * Null when they are in no league. Read on every request: the cached player list is everyone's.
 * A failed read says so, because a missing owner would read as a free agent.
 */
async function loadViewerLeague(
  requestedLeague: string | undefined,
  playerIds: string[],
  isPastSeason: boolean
): Promise<PlayersPageLeague | 'failed' | null> {
  try {
    const userId = await getAuthenticatedUserIdFromServerContext();
    if (!userId) return null;
    const leagues = await loadMemberLeagueOptions(userId);
    const league = await chooseMemberLeague(leagues, requestedLeague);
    if (!league) return null;
    const { open, statuses } = await loadLeagueOwnership(league.id, userId, playerIds);
    return {
      id: league.id,
      name: league.name,
      options: leagues.map(({ id, name }) => ({ id, name })),
      // A past season also lists retired players, whom nobody can add.
      open: open && !isPastSeason,
      statuses,
    };
  } catch (err) {
    logger.error('Failed to read who has each player', err);
    return 'failed';
  }
}

export default async function PlayersPageServer({
  season: requestedSeason,
  search,
  league: requestedLeague,
}: {
  season?: string;
  search?: string;
  league?: string;
} = {}): Promise<JSX.Element> {
  let players: PlayersPageRow[] = [];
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
          <h1 className="heading-section mt-3 text-foreground">Player data could not load.</h1>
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
      <EmptyState
        title="No players are available yet."
        headingLevel={1}
        message="No player records were returned. Check back after the next data refresh or sign in for league-specific player tools."
        action={
          <Link href="/players" className={buttonStyles({ variant: 'primary' })}>
            Refresh
          </Link>
        }
        className="mx-auto max-w-3xl"
      />
    );
  }

  const league = await loadViewerLeague(
    requestedLeague,
    players.map((player) => player.id),
    season !== null && season !== seasons[0]
  );

  return (
    <PlayersPageClient
      players={players}
      seasons={seasons}
      season={season}
      search={search ?? ''}
      league={league}
    />
  );
}
