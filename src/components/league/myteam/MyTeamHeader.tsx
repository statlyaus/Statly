'use client';

import { ChevronLeft, ChevronRight, MessageCircle } from 'lucide-react';
import Link from 'next/link';

import { useLeagueSocialWidget } from '@/components/league/social/LeagueSocialWidgetProvider';
import { TeamMark } from '@/components/scores/MatchupScore';
import {
  buttonStyles,
  chipStyles,
  fieldStyles,
  textLinkStyles,
} from '@/components/ui/controlStyles';
import { ordinal } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { TeamInsights } from '@/server/leagues/teamInsights';

import { FormChips } from '../standings/StandingsBits';
import { formatRecord, matchCentreHref } from '../standings/standingsFormat';
import { describeRecord, roundStateLabel, type ViewedTeam } from './myTeamHelpers';
import type { MyTeamPanelState } from './LeagueMyTeamPanel';

/** One band for the team: who they are, how they are going and who they play this round. */
export function MyTeamHeader({
  team,
  insights,
}: {
  team: MyTeamPanelState;
  insights: TeamInsights | null;
}): React.JSX.Element {
  const { data, leagueId, viewedTeam } = team;
  const summary = data?.team;
  const teamName = viewedTeam?.teamName ?? summary?.teamName;
  const standing = summary?.record
    ? [
        summary.rank
          ? `${ordinal(summary.rank)}${summary.teams ? ` of ${summary.teams}` : ''}`
          : null,
        formatRecord(summary.record.wins, summary.record.losses, summary.record.draws),
      ].filter(Boolean)
    : null;

  return (
    <header className="flex flex-col gap-4 border border-border bg-card px-4 py-4 sm:px-6 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-4">
        {teamName ? (
          <TeamMark
            teamName={teamName}
            logoUrl={summary?.logoUrl ?? null}
            logoFraming={summary?.logoFraming}
            size="lg"
            className="sm:size-16"
          />
        ) : null}
        <div className="min-w-0">
          {viewedTeam ? (
            <h2 id="my-team-heading" className="heading-section break-words text-foreground">
              {viewedTeam.teamName}
            </h2>
          ) : (
            <>
              <h2 id="my-team-heading" className="text-sm font-semibold text-muted-foreground">
                My team
              </h2>
              {teamName ? (
                <p className="heading-section break-words text-foreground">{teamName}</p>
              ) : null}
            </>
          )}
          {data ? (
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              <p>
                {viewedTeam?.coachName ? `${viewedTeam.coachName} · ` : ''}
                {standing ? (
                  <span className="font-semibold text-foreground">{standing.join(' · ')}</span>
                ) : (
                  'No results yet'
                )}
              </p>
              {insights && insights.form.length > 0 ? <FormChips form={insights.form} /> : null}
            </div>
          ) : null}
        </div>
      </div>
      {data ? <RoundOpponent team={team} leagueId={leagueId} /> : null}
      {viewedTeam ? <CoachActions leagueId={leagueId} viewedTeam={viewedTeam} /> : null}
    </header>
  );
}

function RoundOpponent({
  team,
  leagueId,
}: {
  team: MyTeamPanelState;
  leagueId: string;
}): React.JSX.Element | null {
  const { data } = team;
  if (!data) return null;
  const { context, opponentTeam } = data;
  const opponentName = opponentTeam?.teamName ?? context?.opponent?.teamName;
  return (
    <div className="min-w-0 max-lg:border-t max-lg:border-border max-lg:pt-3 lg:text-right">
      <p className="text-sm text-muted-foreground">
        {context
          ? [`Round ${context.round}`, context.aflRound ? `AFL Round ${context.aflRound}` : null]
              .filter(Boolean)
              .join(' · ') + (opponentName ? ' v' : '')
          : data.setupRequired
            ? 'Schedule pending'
            : ''}
      </p>
      {opponentName ? (
        <>
          <p className="heading-card break-words text-foreground">
            <Link
              href={matchCentreHref(leagueId, data.requestedRound, context?.matchupId ?? undefined)}
              className={cn(textLinkStyles, 'max-md:inline-block max-md:py-2')}
            >
              {opponentName}
            </Link>
          </p>
          <p className="text-sm text-muted-foreground">
            {describeRecord(opponentTeam) ?? 'No results yet'}
          </p>
        </>
      ) : context ? (
        <p className="text-sm text-foreground">
          {context.lockState === 'NO_MATCHUP'
            ? 'No matchup this round'
            : 'Opponent to be confirmed'}
        </p>
      ) : null}
    </div>
  );
}

function CoachActions({
  leagueId,
  viewedTeam,
}: {
  leagueId: string;
  viewedTeam: ViewedTeam;
}): React.JSX.Element {
  const social = useLeagueSocialWidget();
  const { memberId, teamName } = viewedTeam;
  return (
    <div className="flex gap-3 *:flex-1 lg:ml-2 lg:*:flex-none">
      <button
        type="button"
        aria-label={`Message ${teamName}`}
        onClick={() => social.open({ leagueId, view: 'chat', coach: { memberId, teamName } })}
        className={buttonStyles()}
      >
        <MessageCircle aria-hidden="true" className="size-4" />
        Message
      </button>
      <Link
        href={`/leagues/${encodeURIComponent(leagueId)}/trades?${new URLSearchParams({ ownerMemberId: memberId }).toString()}`}
        className={buttonStyles({ variant: 'primary' })}
      >
        Offer a trade
      </Link>
    </div>
  );
}

/** How the team is shown, and for which round. */
export function MyTeamControls({ team }: { team: MyTeamPanelState }): React.JSX.Element {
  const { isLoading, now, round, rounds, roundIndex, goToRound, teamView, showTeamView } = team;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div role="group" aria-label="Show the team as" className="flex max-sm:w-full">
        {(['field', 'list'] as const).map((view) => (
          <button
            key={view}
            type="button"
            aria-pressed={teamView === view}
            onClick={() => showTeamView(view)}
            className={cn(
              chipStyles({ picked: teamView === view, tone: 'ink' }),
              'relative justify-center px-5 focus-visible:z-10 max-sm:flex-1',
              view === 'field' ? 'rounded-r-none' : '-ml-px rounded-l-none'
            )}
          >
            {view === 'field' ? 'Field' : 'List'}
          </button>
        ))}
      </div>
      {rounds.length > 0 && round !== null ? (
        // 8px apart, so a focus ring (7px out) never lands on the round menu (Apple, Lockups).
        <div className="flex items-center gap-2 max-sm:w-full">
          <button
            type="button"
            aria-label="Previous round"
            disabled={roundIndex <= 0 || isLoading}
            onClick={() => goToRound(String(rounds[roundIndex - 1].round))}
            className={cn(buttonStyles(), 'size-11 px-0')}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <label className="sr-only" htmlFor="my-team-round">
            Round
          </label>
          <select
            id="my-team-round"
            value={round}
            disabled={isLoading}
            onChange={(event) => goToRound(event.target.value)}
            className={cn(fieldStyles(), 'w-auto font-semibold max-sm:min-w-0 max-sm:flex-1')}
          >
            {rounds.map((entry) => (
              <option key={entry.round} value={entry.round}>
                Round {entry.round} · {roundStateLabel(entry, now)}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-label="Next round"
            disabled={roundIndex < 0 || roundIndex >= rounds.length - 1 || isLoading}
            onClick={() => goToRound(String(rounds[roundIndex + 1].round))}
            className={cn(buttonStyles(), 'size-11 px-0')}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
