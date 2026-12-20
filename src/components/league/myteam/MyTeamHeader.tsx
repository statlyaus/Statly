'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { roundStateLabel } from './myTeamHelpers';
import type { MyTeamPanelState } from './LeagueMyTeamPanel';

/** Heading, round state and the round switcher. */
export function MyTeamHeader({ team }: { team: MyTeamPanelState }) {
  const { data, isLoading, now, round, rounds, roundIndex, goToRound } = team;

  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h2
          id="my-team-heading"
          className="font-display text-2xl font-bold leading-tight text-foreground"
        >
          My team
        </h2>
        <p className="text-sm text-muted-foreground">
          {data?.context
            ? [
                `Round ${data.context.round}`,
                data.context.aflRound ? `AFL Round ${data.context.aflRound}` : null,
                data.context.opponent ? `vs ${data.context.opponent.teamName}` : 'No opponent set',
              ]
                .filter(Boolean)
                .join(' · ')
            : data?.setupRequired
              ? 'Schedule pending'
              : ' '}
        </p>
      </div>
      {rounds.length > 0 && round !== null ? (
        // 8px apart, so a focus ring (7px out) never lands on the round menu (Apple, Lockups).
        <div className="flex items-center gap-2">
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
            className="h-11 rounded-md border border-border bg-card px-3 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-product-ring"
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
    </header>
  );
}
