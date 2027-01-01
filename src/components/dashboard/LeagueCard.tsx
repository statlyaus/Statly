import Link from 'next/link';

import { focusOutline } from '@/components/ui/controlStyles';
import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

import { DraftActions, SeasonActions } from './LeagueCardActions';
import { DraftBody, MatchupBody, SeasonBody } from './LeagueCardBodies';

/** What the league is up to, at the top right of its card. */
function CardStatus({ league }: { league: ManagerHomeLeague }) {
  const { status, matchup } = league;
  const draft = status.kind.startsWith('draft_');
  const live = draft
    ? status.kind === 'draft_live'
    : matchup
      ? matchup.status === 'live'
      : status.kind === 'round_live';
  const label = draft
    ? 'Draft'
    : matchup
      ? matchup.roundLabel
      : 'roundLabel' in status
        ? status.roundLabel
        : status.kind === 'season_complete'
          ? 'Season complete'
          : 'Season setup';
  return (
    <p className="flex shrink-0 items-center gap-2 whitespace-nowrap py-4 text-xs text-muted-foreground">
      {label}
      {live ? (
        <span className="inline-flex items-center gap-1.5 font-bold uppercase text-status-live">
          <span className="size-1.5 rounded-full bg-status-live" aria-hidden="true" />
          Live
        </span>
      ) : !draft && matchup?.status === 'final' ? (
        <span className="font-bold uppercase">Final</span>
      ) : null}
    </p>
  );
}

/** One league on the manager's home page: its name and status, a score or a countdown, two ways in. */
export function LeagueCard({ league, now }: { league: ManagerHomeLeague; now: Date }) {
  const drafting = league.status.kind.startsWith('draft_');
  const headingId = `league-${league.leagueId}`;

  return (
    <article
      className="flex flex-col overflow-hidden rounded-cut bg-card"
      aria-labelledby={headingId}
    >
      <header className="flex items-start justify-between gap-3 px-4 pt-3 md:px-5">
        {/* The link pads itself to a full-size target. */}
        <h3 id={headingId} className="heading-card min-w-0 text-foreground">
          <Link
            href={`/leagues/${encodeURIComponent(league.leagueId)}`}
            className={`inline-block max-w-full break-words py-3 hover:underline ${focusOutline}`}
          >
            {league.leagueName}
          </Link>
        </h3>
        <CardStatus league={league} />
      </header>
      <div className="flex-1 px-4 pb-6 pt-4 md:px-5">
        {drafting ? (
          <DraftBody league={league} now={now} />
        ) : league.matchup ? (
          <MatchupBody league={league} matchup={league.matchup} />
        ) : (
          <SeasonBody league={league} now={now} />
        )}
      </div>
      {drafting ? <DraftActions league={league} now={now} /> : <SeasonActions league={league} />}
    </article>
  );
}
