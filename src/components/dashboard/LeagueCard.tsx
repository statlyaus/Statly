'use client';

import type React from 'react';
import { useEffect, useState } from 'react';

import Link from 'next/link';
import { Check, Copy } from 'lucide-react';

import { lineupHref } from '@/components/league/roundChoice';
import { resultStyle, TeamMark } from '@/components/scores/MatchupScore';
import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { copyText } from '@/lib/copyText';
import { formatLeagueTime } from '@/lib/leagueTime';
import { cn } from '@/lib/utils';
import { leagueJoinUrl } from '@/lib/statlyOrigins';
import type {
  CategoryResult,
  ManagerHomeLeague,
  ManagerHomeMatchup,
  ManagerHomeRecord,
  ManagerHomeTeam,
} from '@/server/dashboard/managerHome';

import {
  categoriesBySide,
  formatCountdown,
  leagueStatusLabel,
  matchupResultLine,
  ordinal,
  plural,
  streakLabel,
} from './dashboardModel';

function LiveLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 font-bold uppercase text-status-live">
      <span className="size-1.5 rounded-full bg-status-live" aria-hidden="true" />
      {children}
    </span>
  );
}

function recordLine(record: ManagerHomeRecord): string {
  const draws = record.draws > 0 ? `–${record.draws}` : '';
  return `${record.wins}–${record.losses}${draws} · ${ordinal(record.rank)}`;
}

const figureStyles = 'font-display font-black tabular-nums leading-none tracking-tight';

/** One half of the board, filled to its edges: yours on cobalt, the other side on ink. */
function Half({ tone, children }: { tone: 'cobalt' | 'ink'; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        'flex min-w-0 items-center justify-between gap-3 px-4 py-4 max-md:flex-col max-md:gap-3 md:min-h-28 md:px-6',
        tone === 'cobalt'
          ? 'ground-cobalt max-md:items-start'
          : 'ground-ink flex-row-reverse text-right max-md:items-end'
      )}
    >
      {children}
    </div>
  );
}

/** A team's name and record, with its symbol when it has one, and its score on the inside edge. */
function TeamHalf({
  team,
  detail,
  tone,
  score = null,
}: {
  team: ManagerHomeTeam;
  detail: string | null;
  tone: 'cobalt' | 'ink';
  score?: number | null;
}) {
  return (
    <Half tone={tone}>
      <div
        className={cn(
          'flex min-w-0 max-w-full items-center gap-3 max-md:flex-col max-md:gap-2',
          tone === 'ink' ? 'flex-row-reverse max-md:items-end' : 'max-md:items-start'
        )}
      >
        {team.logoUrl ? <TeamMark {...team} side={tone} /> : null}
        <div className="min-w-0 max-w-full">
          <p className="break-words font-display text-base font-bold leading-tight text-foreground md:text-xl">
            {team.teamName}
          </p>
          {detail ? (
            <p className="mt-1 text-xs tabular-nums text-muted-foreground">{detail}</p>
          ) : null}
        </div>
      </div>
      {score === null ? null : (
        <p aria-hidden="true" className={cn(figureStyles, 'text-5xl text-foreground md:text-6xl')}>
          {score}
        </p>
      )}
    </Half>
  );
}

/** The ink half when there is no opponent to show: a countdown, a pick number or a ladder place. */
function FigureHalf({ value, label }: { value: string; label: string }) {
  return (
    <Half tone="ink">
      <p className="ml-auto">
        <span className={cn(figureStyles, 'block text-3xl text-foreground md:text-4xl')}>
          {value}
        </span>
        <span className="mt-1 block text-xs text-muted-foreground">{label}</span>
      </p>
    </Half>
  );
}

function Board({ children }: { children: React.ReactNode }) {
  return <div className="relative grid grid-cols-2">{children}</div>;
}

const sideFill: Record<CategoryResult, string> = {
  won: 'ground-cobalt',
  lost: 'ground-ink',
  drawn: 'bg-border text-foreground',
  pending: 'bg-muted text-muted-foreground',
};

/** Every category on the side of the team winning it: yours from the left, theirs from the right. */
function CategoryBar({ matchup }: { matchup: ManagerHomeMatchup }) {
  const categories = categoriesBySide(matchup);
  return (
    <ul aria-label="Categories" className="flex gap-0.5">
      {categories.map((category) => (
        <li key={category.key} title={category.label} className="min-w-0 flex-1">
          <span
            aria-hidden="true"
            className={cn(
              'flex h-10 flex-col items-center justify-center gap-1 font-display text-[0.6875rem] font-semibold leading-none',
              sideFill[category.result]
            )}
          >
            {/* Past ten, the short names run into each other on a phone; the letters still fit. */}
            <span className={categories.length > 10 ? 'max-md:hidden' : undefined}>
              {category.shortLabel}
            </span>
            <span className="font-black">{resultStyle[category.result].letter}</span>
          </span>
          <span className="sr-only">
            {category.label}: {resultStyle[category.result].label}
          </span>
        </li>
      ))}
    </ul>
  );
}

function MatchupBody({
  league,
  matchup,
}: {
  league: ManagerHomeLeague;
  matchup: ManagerHomeMatchup;
}) {
  const { opponent } = matchup;
  const streak = streakLabel(league.form);
  const detail = league.record
    ? `${recordLine(league.record)}${streak ? ` · ${streak}` : ''}`
    : null;
  if (!opponent) {
    return (
      <Board>
        <TeamHalf team={league} detail={detail} tone="cobalt" />
        <FigureHalf value="Bye" label="this round" />
      </Board>
    );
  }

  const scheduled = matchup.status === 'scheduled';
  const scored = !scheduled && !matchup.scoreUnavailable;
  const timing =
    matchup.status === 'live' && matchup.endsAt
      ? `Closes ${formatLeagueTime(matchup.endsAt, league.timeZone)}`
      : scheduled && matchup.startsAt
        ? `Starts ${formatLeagueTime(matchup.startsAt, league.timeZone)}`
        : null;

  return (
    <>
      <Board>
        <TeamHalf
          team={league}
          detail={detail}
          tone="cobalt"
          score={scored ? matchup.yourCategoryWins : null}
        />
        <TeamHalf
          team={opponent}
          detail={opponent.record ? recordLine(opponent.record) : null}
          tone="ink"
          score={scored ? matchup.opponentCategoryWins : null}
        />
        {scored ? null : (
          <span className="ground-white absolute left-1/2 top-1/2 flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-cut font-display text-sm font-bold">
            v
          </span>
        )}
      </Board>
      <div className="px-4 pt-4 md:px-6">
        <p className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
          <span className="font-semibold text-foreground">
            {matchupResultLine(matchup)}
            {scored ? (
              <span className="sr-only">
                , {matchup.yourCategoryWins} categories to {matchup.opponentCategoryWins}
              </span>
            ) : null}
          </span>
          {timing ? <span className="text-muted-foreground">{timing}</span> : null}
        </p>
        {/* Both teams forfeited: nobody won a category, so there is no side to put one on. */}
        {scored && matchup.forfeit !== 'both' ? (
          <div className="mt-3">
            <CategoryBar matchup={matchup} />
          </div>
        ) : null}
      </div>
    </>
  );
}

function CopyInviteLink({ inviteCode }: { inviteCode: string }) {
  // An object, so pressing the button again starts the three seconds over.
  const [copy, setCopy] = useState<{ status: 'idle' | 'copied' | 'error' }>({ status: 'idle' });

  useEffect(() => {
    if (copy.status === 'idle') return;
    const timer = window.setTimeout(() => setCopy({ status: 'idle' }), 3000);
    return () => window.clearTimeout(timer);
  }, [copy]);

  const handleCopy = async () => {
    const copied = await copyText(leagueJoinUrl(inviteCode));
    setCopy({ status: copied ? 'copied' : 'error' });
  };
  const Icon = copy.status === 'copied' ? Check : Copy;

  return (
    <span className="flex flex-wrap items-center justify-end gap-x-3">
      <button
        type="button"
        onClick={() => void handleCopy()}
        className={cn(buttonStyles({ variant: 'ghost', size: 'sm' }), '-mr-3 text-primary')}
      >
        <Icon className="size-4" aria-hidden="true" />
        {copy.status === 'copied' ? 'Invite link copied' : 'Copy invite link'}
      </button>
      <span
        role="status"
        aria-live="polite"
        className={copy.status === 'error' ? 'text-xs text-destructive-text' : 'sr-only'}
      >
        {copy.status === 'copied'
          ? 'Invite link copied to clipboard.'
          : copy.status === 'error'
            ? 'Could not copy invite link. Open Teams to copy it manually.'
            : ''}
      </span>
    </span>
  );
}

/** One segment per place in the league, filled once a team has taken it. */
function PlacesBar({ league }: { league: ManagerHomeLeague }) {
  const open = Math.max(0, league.maxTeams - league.memberCount);
  return (
    <div>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-x-3">
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">
            {plural(league.memberCount, 'team', 'teams')} of {league.maxTeams}
          </span>
          {open > 0 && !league.inviteCode ? ' · No more teams can join' : ' joined'}
        </p>
        {open > 0 && league.inviteCode ? <CopyInviteLink inviteCode={league.inviteCode} /> : null}
      </div>
      <div
        role="progressbar"
        aria-label="League fill progress"
        aria-valuenow={league.memberCount}
        aria-valuemin={0}
        aria-valuemax={league.maxTeams}
        className="mt-1 flex gap-0.5"
      >
        {Array.from({ length: league.maxTeams }, (_, index) => (
          <span
            key={index}
            className={cn('h-2 flex-1', index < league.memberCount ? 'bg-primary' : 'bg-muted')}
          />
        ))}
      </div>
    </div>
  );
}

function draftFigure(
  status: ManagerHomeLeague['status'],
  now: Date
): { value: string; label: string } {
  if (status.kind === 'draft_live') {
    return { value: `Pick ${status.currentPick}`, label: `of ${status.totalPicks}` };
  }
  if (status.kind === 'draft_paused') return { value: 'Paused', label: 'draft' };
  if (status.kind !== 'draft_scheduled' || !status.startsAt) {
    return { value: 'Not set', label: 'draft date' };
  }
  const countdown = formatCountdown(status.startsAt, now);
  return countdown
    ? { value: countdown, label: 'until draft' }
    : { value: 'Overdue', label: 'draft start' };
}

function DraftBody({ league, now }: { league: ManagerHomeLeague; now: Date }) {
  return (
    <>
      <Board>
        <TeamHalf
          team={league}
          detail={
            league.yourDraftSlot ? `You have pick ${league.yourDraftSlot}` : 'Draft order pending'
          }
          tone="cobalt"
        />
        <FigureHalf {...draftFigure(league.status, now)} />
      </Board>
      {league.status.kind === 'draft_scheduled' ? (
        <div className="px-4 pt-3 md:px-6">
          <PlacesBar league={league} />
        </div>
      ) : null}
    </>
  );
}

/** Between matchups: before the first round and after the last one. */
function SeasonBody({ league }: { league: ManagerHomeLeague }) {
  const { record } = league;
  return (
    <Board>
      <TeamHalf team={league} detail={record ? recordLine(record) : null} tone="cobalt" />
      {record ? (
        <FigureHalf value={ordinal(record.rank)} label="on the ladder" />
      ) : (
        <FigureHalf value={`${league.memberCount}`} label="teams" />
      )}
    </Board>
  );
}

interface CardAction {
  label: string;
  href: string;
  count?: string;
}

function draftActions(league: ManagerHomeLeague, now: Date): CardAction[] {
  const { status } = league;
  const base = `/leagues/${encodeURIComponent(league.leagueId)}`;
  if (status.kind === 'draft_live') {
    return [
      { label: 'Enter draft room', href: `/drafts/${encodeURIComponent(status.draftId)}` },
      { label: 'League', href: base },
    ];
  }
  const practice = {
    label: 'Practice draft',
    href: `/drafts/practice?leagueId=${encodeURIComponent(league.leagueId)}`,
  };
  // Without a draft there is no room to open, so the button goes to where the draft is set up.
  const draftId =
    status.kind === 'draft_scheduled' || status.kind === 'draft_paused' ? status.draftId : null;
  if (draftId) {
    return [
      {
        label: status.kind === 'draft_paused' ? 'Open draft room' : 'Open draft lobby',
        href: `/drafts/${encodeURIComponent(draftId)}`,
      },
      practice,
    ];
  }
  const needsDraftDate =
    status.kind === 'draft_scheduled' &&
    league.role === 'commissioner' &&
    (!status.startsAt || new Date(status.startsAt) <= now);
  return [
    {
      label: needsDraftDate ? 'Set draft date' : 'View draft details',
      href: `${base}?tab=draft`,
    },
    practice,
  ];
}

function seasonActions(league: ManagerHomeLeague): CardAction[] {
  const base = `/leagues/${encodeURIComponent(league.leagueId)}`;
  const { lineup } = league;
  return [
    {
      label: 'Lineup',
      // The spots counted on this link are the next round's, so it opens that round.
      href: lineup ? lineupHref(league.leagueId, lineup.round) : `${base}?tab=lineup`,
      ...(lineup ? { count: `${lineup.filled}/${lineup.required}` } : {}),
    },
    league.matchup
      ? { label: 'Match centre', href: `${base}?tab=matchups` }
      : { label: 'Ladder', href: `${base}?tab=standings` },
  ];
}

/**
 * One league on the manager's home page, in the same rows whatever the season is doing: the
 * league and its status, a board in two halves, one bar, and two ways in.
 */
export function LeagueCard({
  league,
  now,
  lead = false,
}: {
  league: ManagerHomeLeague;
  now: Date;
  /** The page's one primary button sits on this card. */
  lead?: boolean;
}) {
  const inSeason = !league.status.kind.startsWith('draft_');
  const { matchup } = league;
  const actions = inSeason ? seasonActions(league) : draftActions(league, now);
  const headingId = `league-${league.leagueId}`;
  const showMatchup = inSeason && matchup;
  const undated = league.status.kind === 'draft_scheduled' && !league.status.startsAt;
  const boardSaysStatus = undated || league.status.kind === 'draft_paused';
  // A date is too long to share a phone's line with the league's name, so it takes the next line.
  const dated = !showMatchup && 'startsAt' in league.status && Boolean(league.status.startsAt);

  return (
    <article
      className="flex h-full flex-col overflow-hidden rounded-cut border border-border bg-card"
      aria-labelledby={headingId}
    >
      <header
        className={cn(
          'flex min-h-11 items-center justify-between gap-x-3 border-b border-border px-4 md:px-6',
          dated && 'max-md:flex-col max-md:items-start max-md:pb-3'
        )}
      >
        {/* The link wraps and pads itself to a full-size target, without moving anything. */}
        <h3 id={headingId} className="heading-card min-w-0 text-foreground">
          <Link
            href={`/leagues/${encodeURIComponent(league.leagueId)}`}
            className={`inline-block max-w-full break-words py-3 hover:underline ${focusOutline}`}
          >
            {league.leagueName}
          </Link>
        </h3>
        <p className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground max-md:max-w-full">
          {showMatchup ? (
            <>
              {matchup.roundLabel}
              {matchup.status === 'live' ? <LiveLabel>Live</LiveLabel> : null}
              {matchup.status === 'final' ? (
                <span className="font-bold uppercase">Final</span>
              ) : null}
            </>
          ) : league.status.kind === 'draft_live' ? (
            <LiveLabel>Draft live</LiveLabel>
          ) : boardSaysStatus ? null : (
            leagueStatusLabel(league.status, league.timeZone, now)
          )}
        </p>
      </header>

      <div className="flex-1">
        {showMatchup ? <MatchupBody league={league} matchup={matchup} /> : null}
        {inSeason && !matchup ? <SeasonBody league={league} /> : null}
        {!inSeason ? <DraftBody league={league} now={now} /> : null}
      </div>

      <nav aria-label={`${league.leagueName} shortcuts`} className="flex gap-2 p-4 md:px-6">
        {actions.map((action, index) => (
          <Link
            key={action.label}
            href={action.href}
            className={cn(
              buttonStyles({ variant: lead && index === 0 ? 'primary' : 'outline', size: 'sm' }),
              'flex-1 max-md:px-2'
            )}
          >
            {action.label}
            {action.count ? (
              <span className="font-medium tabular-nums text-muted-foreground">{action.count}</span>
            ) : null}
          </Link>
        ))}
      </nav>
    </article>
  );
}
