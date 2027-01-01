import { formatLeagueTime } from '@/lib/leagueTime';
import { viewerForfeitLine } from '@/lib/leagues/forfeit';
import { cn } from '@/lib/utils';
import type {
  ManagerHomeLeague,
  ManagerHomeMatchup,
  ManagerHomeRecord,
  ManagerHomeTeam,
} from '@/server/dashboard/managerHome';

import { formatCountdown, ordinal } from './dashboardModel';
import { TeamJumper } from './TeamJumper';

const figureStyles = 'font-display font-black tabular-nums leading-none tracking-tight';

function recordLine(record: ManagerHomeRecord): string {
  const draws = record.draws > 0 ? `–${record.draws}` : '';
  return `${record.wins}–${record.losses}${draws} · ${ordinal(record.rank)}`;
}

function Team({ team, detail }: { team: ManagerHomeTeam; detail: string | null }) {
  return (
    <div className="flex min-w-0 flex-col items-center text-center">
      <TeamJumper team={team} size="lg" />
      <p className="mt-3 max-w-full break-words font-display text-sm font-bold leading-tight text-foreground">
        {team.teamName}
      </p>
      {detail ? <p className="mt-1 text-xs tabular-nums text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

/** Your team, and the one thing to know about the league when it has no opponent to show. */
function TeamAndFigure({
  league,
  detail,
  value,
  label,
}: {
  league: ManagerHomeLeague;
  detail: string | null;
  value: string;
  label?: string | null;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3">
      <Team team={league} detail={detail} />
      <p className="text-center">
        <span className={cn(figureStyles, 'block text-4xl text-foreground')}>{value}</span>
        {label ? <span className="mt-3 block text-sm text-muted-foreground">{label}</span> : null}
      </p>
    </div>
  );
}

/** How the categories are shared out: yours from the left, theirs from the right. */
function CategoryBar({ matchup }: { matchup: ManagerHomeMatchup }) {
  const between = matchup.categories.filter(
    ({ result }) => result === 'drawn' || result === 'pending'
  ).length;
  return (
    <div className="flex h-1.5 gap-0.5" aria-hidden="true">
      {[
        { side: 'bg-primary', count: matchup.yourCategoryWins },
        { side: 'bg-border', count: between },
        { side: 'bg-foreground', count: matchup.opponentCategoryWins },
      ].map(({ side, count }) =>
        count > 0 ? <span key={side} className={side} style={{ flexGrow: count }} /> : null
      )}
    </div>
  );
}

export function MatchupBody({
  league,
  matchup,
}: {
  league: ManagerHomeLeague;
  matchup: ManagerHomeMatchup;
}) {
  const { opponent, yourCategoryWins: yours, opponentCategoryWins: theirs } = matchup;
  const detail = league.record ? recordLine(league.record) : null;
  if (!opponent) return <TeamAndFigure league={league} detail={detail} value="Bye" />;

  const scheduled = matchup.status === 'scheduled';
  const scored = !scheduled && !matchup.scoreUnavailable;
  const note = matchup.scoreUnavailable
    ? 'Score didn’t load'
    : scheduled
      ? matchup.startsAt && formatLeagueTime(matchup.startsAt, league.timeZone)
      : matchup.forfeit && viewerForfeitLine(matchup.forfeit, 'home');

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-1 md:gap-2">
        <Team team={league} detail={detail} />
        {scored ? (
          <p
            className={cn(
              figureStyles,
              'flex h-20 items-center gap-2 text-5xl text-foreground md:gap-3'
            )}
          >
            <span className="sr-only">
              {yours} {yours === 1 ? 'category' : 'categories'} to {theirs}
            </span>
            <span aria-hidden="true" className={cn(yours < theirs && 'text-muted-foreground')}>
              {yours}
            </span>
            <span aria-hidden="true" className="h-px w-3 bg-input" />
            <span aria-hidden="true" className={cn(theirs < yours && 'text-muted-foreground')}>
              {theirs}
            </span>
          </p>
        ) : (
          <p className="flex h-20 items-center px-4 font-display text-2xl font-bold text-muted-foreground">
            v
          </p>
        )}
        <Team team={opponent} detail={opponent.record ? recordLine(opponent.record) : null} />
      </div>
      <div className="mt-5">
        {note ? (
          <p className="text-center text-sm text-muted-foreground">{note}</p>
        ) : scored ? (
          <CategoryBar matchup={matchup} />
        ) : null}
      </div>
    </>
  );
}

export function DraftBody({ league, now }: { league: ManagerHomeLeague; now: Date }) {
  const { status } = league;
  if (status.kind === 'draft_live') {
    return (
      <TeamAndFigure
        league={league}
        detail={null}
        value={`Pick ${status.currentPick}`}
        label={`of ${status.totalPicks}`}
      />
    );
  }
  if (status.kind === 'draft_paused') {
    return <TeamAndFigure league={league} detail={null} value="Paused" />;
  }
  const startsAt = status.kind === 'draft_scheduled' ? status.startsAt : null;
  return (
    <TeamAndFigure
      league={league}
      detail={`${league.memberCount} of ${league.maxTeams} teams`}
      value={startsAt ? (formatCountdown(startsAt, now) ?? 'Overdue') : 'No date'}
      label={startsAt ? formatLeagueTime(startsAt, league.timeZone) : null}
    />
  );
}

/** Between matchups: before the first round and after the last one. */
export function SeasonBody({ league, now }: { league: ManagerHomeLeague; now: Date }) {
  const { record, status } = league;
  const startsAt = status.kind === 'round_upcoming' ? status.startsAt : null;
  const countdown = formatCountdown(startsAt, now);
  const detail = record ? recordLine(record) : null;
  if (startsAt && countdown) {
    return (
      <TeamAndFigure
        league={league}
        detail={detail}
        value={countdown}
        label={formatLeagueTime(startsAt, league.timeZone)}
      />
    );
  }
  return record ? (
    <TeamAndFigure
      league={league}
      detail={detail}
      value={ordinal(record.rank)}
      label={`of ${record.teams} teams`}
    />
  ) : (
    <TeamAndFigure league={league} detail={null} value={`${league.memberCount}`} label="teams" />
  );
}
