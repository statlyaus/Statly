import Link from 'next/link';

import { TeamMark } from '@/components/scores/MatchupScore';
import { DisclosureChevron } from '@/components/ui/Disclosure';
import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { ManagerHomeLeague, ManagerHomeTeam } from '@/server/dashboard/managerHome';

import { buildScoreboard, plural, type BarPart } from './dashboardModel';
import { LeagueJobs, LeagueMainAction } from './LeagueActions';
import { LeagueCategories } from './LeagueCategories';

const nameStyles =
  'font-display text-base font-extrabold leading-6 tracking-tight text-foreground lg:text-xl';
const detailStyles = 'text-sm font-medium leading-5 tabular-nums text-foreground';
const figureStyles =
  'flex h-12 items-center justify-center font-display font-black leading-none tracking-[-0.045em] tabular-nums lg:h-14';

const BAR_TONES: Record<BarPart, string> = {
  yours: 'bg-primary',
  open: 'bg-border',
  theirs: 'bg-foreground',
};

/** A number that rolls up into place when it changes. */
function RollingNumber({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn('overflow-hidden px-1', className)}>
      <span
        key={value}
        className="block transition duration-500 ease-out motion-safe:starting:translate-y-full motion-safe:starting:opacity-0"
      >
        {value}
      </span>
    </span>
  );
}

/** A team's name over its record, on the row's outer edge, with the symbol its coach uploaded. */
function Side({
  title,
  detail,
  team,
  right,
}: {
  title: string;
  detail: string | null;
  team?: ManagerHomeTeam | null;
  right?: boolean;
}) {
  return (
    <div className={cn('flex min-w-0 items-start gap-3', right && 'flex-row-reverse text-right')}>
      <div className="min-w-0 flex-1">
        <p className={cn(nameStyles, 'line-clamp-2 break-words lg:line-clamp-1')}>{title}</p>
        {detail ? <p className={cn(detailStyles, 'mt-1')}>{detail}</p> : null}
      </div>
      {team?.logoUrl ? (
        // A phone has no room for it beside the name.
        <span className="hidden sm:block">
          <TeamMark {...team} />
        </span>
      ) : null}
    </div>
  );
}

/**
 * One league on the manager's home page. Every league uses the same columns whatever it is up to,
 * so names, scores, bars and buttons line up down the page.
 */
export function LeagueRow({
  league,
  now,
  open,
  onToggle,
}: {
  league: ManagerHomeLeague;
  now: Date;
  open: boolean;
  onToggle: () => void;
}) {
  const board = buildScoreboard(league, now);
  const headingId = `league-${league.leagueId}`;
  const panelId = `categories-${league.leagueId}`;
  const base = `/leagues/${encodeURIComponent(league.leagueId)}`;
  const { matchup } = league;
  const categories = board.score && matchup?.opponent ? matchup.categories : [];

  return (
    <article
      aria-labelledby={headingId}
      className="[--league-column:10rem] xl:[--league-column:13rem]"
    >
      <div className="grid gap-y-4 px-4 py-5 md:px-6 lg:grid-cols-[var(--league-column)_minmax(0,1fr)_2.75rem_9.5rem] lg:items-start lg:gap-x-4 lg:py-7 xl:grid-cols-[var(--league-column)_minmax(0,1fr)_2.75rem_11rem] xl:gap-x-6">
        <div className="flex min-w-0 items-start justify-between gap-4 lg:block">
          <div className="min-w-0">
            <h3 id={headingId} className={cn(nameStyles, 'break-words')}>
              {/* The link pads itself to a full-size target. */}
              <Link
                href={base}
                className={`-my-2.5 inline-block max-w-full py-2.5 underline-offset-4 hover:underline ${focusOutline}`}
              >
                {league.leagueName}
              </Link>
            </h3>
            <p className={cn(detailStyles, 'mt-1 flex items-center gap-2')}>
              {board.status}
              {board.live ? (
                <span className="inline-flex items-center gap-1.5 font-bold text-status-live">
                  <span
                    className="size-2 rounded-full bg-status-live motion-safe:animate-pulse"
                    aria-hidden="true"
                  />
                  Live
                </span>
              ) : board.final ? (
                <span className="font-bold">Final</span>
              ) : null}
            </p>
          </div>
          <LeagueJobs league={league} />
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_7.5rem_minmax(0,1fr)] items-start gap-x-3 gap-y-3 lg:grid-cols-[minmax(0,1fr)_9rem_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_11rem_minmax(0,1fr)] xl:gap-x-6">
          <Side title={league.teamName} detail={board.yourDetail} team={league} />
          {matchup?.opponent ? (
            <Link
              href={`${base}?tab=matchups`}
              aria-label={
                board.score
                  ? `Matchup, ${plural(board.score[0], 'category', 'categories')} to ${board.score[1]}`
                  : `Matchup v ${matchup.opponent.teamName}`
              }
              className={cn(
                figureStyles,
                focusOutline,
                'rounded-cut text-5xl text-foreground lg:text-[4rem]'
              )}
            >
              {board.score ? (
                <>
                  <RollingNumber value={board.score[0]} className="text-primary" />
                  <span className="mx-1 h-0.5 w-3 bg-foreground" />
                  <RollingNumber value={board.score[1]} />
                </>
              ) : (
                board.headline
              )}
            </Link>
          ) : (
            <p
              className={cn(
                figureStyles,
                'whitespace-nowrap text-[1.75rem] text-foreground lg:text-4xl xl:text-5xl'
              )}
            >
              {board.headline}
            </p>
          )}
          {board.other ? <Side {...board.other} team={matchup?.opponent} right /> : <span />}
          {board.note ? (
            <p className={cn(detailStyles, 'col-span-3 text-center')}>{board.note}</p>
          ) : board.bar.length > 0 ? (
            <div aria-hidden="true" className="col-span-3 flex gap-1">
              {board.bar.map((part, index) => (
                <span
                  key={index}
                  style={{ transitionDelay: `${index * 35}ms` }}
                  className={cn(
                    'h-2 flex-1 origin-left transition duration-500 motion-safe:starting:scale-x-0',
                    BAR_TONES[part]
                  )}
                />
              ))}
            </div>
          ) : null}
        </div>

        <div className="flex gap-2 lg:contents">
          <LeagueMainAction
            league={league}
            now={now}
            className="flex-1 lg:col-start-4 lg:row-start-1"
          />
          {categories.length > 0 ? (
            <button
              type="button"
              aria-expanded={open}
              aria-controls={panelId}
              aria-label={`${league.leagueName} categories`}
              onClick={onToggle}
              className={cn(
                buttonStyles({ variant: 'ghost' }),
                'w-11 px-0 lg:col-start-3 lg:row-start-1'
              )}
            >
              <DisclosureChevron open={open} className="size-5" strokeWidth={2.5} />
            </button>
          ) : null}
        </div>
      </div>

      {categories.length > 0 && matchup?.opponent ? (
        <div
          id={panelId}
          inert={!open}
          className={cn(
            'grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none',
            open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
          )}
        >
          <div className="min-w-0 overflow-hidden">
            <LeagueCategories
              teamName={league.teamName}
              opponentName={matchup.opponent.teamName}
              categories={categories}
            />
          </div>
        </div>
      ) : null}
    </article>
  );
}
