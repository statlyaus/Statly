'use client';

import { useState } from 'react';
import Link from 'next/link';

import { getSocialTabHref } from '@/components/league/leagueTabModel';
import { getActivityPresentation } from '@/components/league/social/ActivityPanel';
import SafeSocialText from '@/components/league/social/SafeSocialText';
import { badgeStyles, chipStyles, focusInset } from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

type ActivityFilter = 'all' | 'yours';

export function LeagueActivityRail({ league }: { league: ManagerHomeLeague }) {
  const [filter, setFilter] = useState<ActivityFilter>('all');
  const events = league.recentActivity ?? [];
  const relevantEvents = events.filter((event) => event.involvesYourTeam || event.involvesOpponent);
  const visible = filter === 'yours' && relevantEvents.length > 0 ? relevantEvents : events;
  const headingId = `activity-${league.leagueId}`;

  return (
    <section
      aria-labelledby={headingId}
      className="overflow-hidden rounded-cut border border-border bg-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 id={headingId} className="heading-card text-foreground">
          League activity
        </h2>
        <span className="text-xs font-medium text-muted-foreground">{league.leagueName}</span>
      </div>

      {relevantEvents.length > 0 ? (
        <div
          role="group"
          aria-label="Filter league activity"
          className="flex flex-wrap gap-2 border-b border-border bg-muted px-4 py-2.5"
        >
          <button
            type="button"
            aria-pressed={filter === 'all'}
            onClick={() => setFilter('all')}
            className={chipStyles({ picked: filter === 'all', tone: 'ink' })}
          >
            All ({events.length})
          </button>
          <button
            type="button"
            aria-pressed={filter === 'yours'}
            onClick={() => setFilter('yours')}
            className={chipStyles({ picked: filter === 'yours', tone: 'ink' })}
          >
            Your team ({relevantEvents.length})
          </button>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          No league activity yet. Draft picks, waiver claims and trades appear here.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {visible.map((event) => {
            const presentation = getActivityPresentation(event.content);
            return (
              <li key={event.id} className="px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`text-xs font-semibold ${presentation.labelClass}`}>
                      {presentation.label}
                    </span>
                    {event.involvesYourTeam ? (
                      <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
                        Your team
                      </span>
                    ) : null}
                    {event.involvesOpponent ? (
                      <span className={badgeStyles({ tone: 'brand', size: 'xs' })}>Opponent</span>
                    ) : null}
                  </div>
                  <time
                    dateTime={event.createdAt}
                    className="text-xs tabular-nums text-muted-foreground"
                  >
                    {formatLeagueTime(event.createdAt, league.timeZone)}
                  </time>
                </div>
                <SafeSocialText value={event.content} className="mt-1 leading-snug" />
              </li>
            );
          })}
        </ul>
      )}

      <Link
        href={getSocialTabHref(league.leagueId, 'activity')}
        className={`flex min-h-11 items-center justify-center border-t border-border text-sm font-semibold text-foreground hover:bg-muted ${focusInset}`}
      >
        All league activity
      </Link>
    </section>
  );
}
