'use client';

import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';

import { StandingsFinalsBracket } from '@/components/league/standings/StandingsFinalsBracket';
import { StandingsLadder } from '@/components/league/standings/StandingsLadder';
import { StandingsPastSeasons } from '@/components/league/standings/StandingsPastSeasons';
import { StandingsPreseason } from '@/components/league/standings/StandingsPreseason';
import { StandingsRace } from '@/components/league/standings/StandingsRace';
import { StandingsResults } from '@/components/league/standings/StandingsResults';
import {
  openStandingsView,
  readStandingsView,
  type StandingsView,
} from '@/components/league/standings/standingsAddress';
import type { StandingsData } from '@/components/league/standings/standingsFormat';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, focusInset } from '@/components/ui/controlStyles';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import { ordinal } from '@/lib/formatters';
import type { League, LeagueMember } from '@/types/leagues';

import { useLiveRefresh } from './useLiveRefresh';

interface LeagueStandingsPanelProps {
  league: League;
  members: readonly LeagueMember[];
  currentUserId?: string;
}

const VIEWS: Array<{ id: StandingsView; label: string }> = [
  { id: 'ladder', label: 'Ladder' },
  { id: 'race', label: 'Race' },
  { id: 'results', label: 'Results' },
  { id: 'finals', label: 'Finals' },
];
const PAST_SEASONS_VIEW = { id: 'past', label: 'Past seasons' } as const;

/** The tab strip scrolls sideways on phones, where the last tab starts half hidden. */
function scrollTabIntoView(tab: HTMLElement) {
  tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function LeagueStandingsPanel({
  league,
  members,
  currentUserId,
}: LeagueStandingsPanelProps) {
  const leagueId = league.id;
  const [data, setData] = useState<StandingsData | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const chosenView = readStandingsView(useSearchParams());
  // Only the latest request may update the page, so a slow one cannot bring back older scores.
  const latestRequestRef = useRef(0);

  /** A background refresh keeps the standings on screen while it loads and if it fails. */
  const loadStandings = useCallback(
    async ({ background = false }: { background?: boolean } = {}) => {
      const requestId = ++latestRequestRef.current;
      try {
        const response = await authenticatedFetch(
          `/api/leagues/${encodeURIComponent(leagueId)}/standings`,
          {},
          currentUserId
        );
        const payload = (await response.json().catch(() => null)) as {
          success?: boolean;
          data?: StandingsData;
          error?: string;
        } | null;
        if (!response.ok || !payload?.success || !payload.data) {
          throw new Error(payload?.error ?? 'Standings did not load. Try again in a few minutes.');
        }
        if (requestId === latestRequestRef.current) setData(payload.data);
      } catch (error) {
        if (background || requestId !== latestRequestRef.current) return;
        setMessage(
          error instanceof Error
            ? error.message
            : 'Standings did not load. Try again in a few minutes.'
        );
      }
    },
    [leagueId, currentUserId]
  );
  useEffect(() => {
    void loadStandings();
  }, [loadStandings]);
  useLiveRefresh(Boolean(data?.liveRound), () => void loadStandings({ background: true }));

  // The panel can move to a league that has no past seasons.
  const view = chosenView === 'past' && !data?.hasPastSeasons ? 'ladder' : chosenView;
  const views = data?.hasPastSeasons ? [...VIEWS, PAST_SEASONS_VIEW] : VIEWS;
  const latestCompleted = data?.completedRounds.at(-1) ?? null;
  const isPreseason = Boolean(data && !latestCompleted && !data.liveRound);
  const you = data?.teams.find((team) => team.memberId === data.viewerMemberId) ?? null;
  const summary = data
    ? [
        latestCompleted ? `After round ${latestCompleted}` : 'No rounds completed yet',
        data.liveRound ? `Round ${data.liveRound} live` : null,
        // The ladder says so itself before the season.
        data.finalsTeams > 0 && !(isPreseason && view === 'ladder')
          ? `Top ${data.finalsTeams} make finals`
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : null;

  return (
    <section className="space-y-4" aria-labelledby="league-standings-heading">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 id="league-standings-heading" className="heading-section text-foreground">
            Standings
          </h2>
          <p className="text-sm text-muted-foreground">{summary ?? ' '}</p>
        </div>
        {you && !isPreseason ? (
          <p className="text-sm text-foreground">
            <span className="text-muted-foreground">Your team </span>
            <span className="font-semibold">
              {ordinal(you.rank)} · {you.wins}–{you.losses}
              {you.draws ? `–${you.draws}` : ''}
            </span>
            {data && data.finalsTeams > 0 ? (
              <span className="text-muted-foreground">
                {' '}
                ·{' '}
                {you.rank <= data.finalsTeams
                  ? 'in the finals places'
                  : `${gamesToFinals(data, you.rank)} out of the finals`}
              </span>
            ) : null}
          </p>
        ) : null}
      </header>

      <div
        role="tablist"
        aria-label="Standings view"
        className="flex gap-1 overflow-x-auto overscroll-x-contain border-b border-border [scrollbar-width:thin]"
      >
        {views.map((entry, index) => (
          <button
            key={entry.id}
            type="button"
            role="tab"
            id={`standings-tab-${entry.id}`}
            tabIndex={view === entry.id ? 0 : -1}
            aria-selected={view === entry.id}
            aria-controls="standings-view"
            onClick={(event) => {
              openStandingsView(entry.id);
              // Safari does not focus a clicked button.
              scrollTabIntoView(event.currentTarget);
            }}
            onFocus={(event) => scrollTabIntoView(event.currentTarget)}
            onKeyDown={(event) => {
              let nextIndex = -1;
              if (event.key === 'ArrowRight') nextIndex = (index + 1) % views.length;
              else if (event.key === 'ArrowLeft')
                nextIndex = (index - 1 + views.length) % views.length;
              else if (event.key === 'Home') nextIndex = 0;
              else if (event.key === 'End') nextIndex = views.length - 1;
              if (nextIndex === -1) return;
              event.preventDefault();
              const next = views[nextIndex];
              if (!next) return;
              openStandingsView(next.id);
              document.getElementById(`standings-tab-${next.id}`)?.focus();
            }}
            // Bar tabs draw the ring inside, so it never covers the next tab (Apple, Lockups).
            className={`min-h-11 shrink-0 border-b-[3px] px-3 text-sm font-semibold ${focusInset} ${
              view === entry.id
                ? 'border-product-ring text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            }`}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {message ? (
        <div role="alert" className="border border-border bg-card px-4 py-3 text-sm">
          <p>{message}</p>
          <button
            type="button"
            onClick={() => {
              setMessage(null);
              void loadStandings();
            }}
            className={buttonStyles({ className: 'mt-2' })}
          >
            Try again
          </button>
        </div>
      ) : null}

      <div id="standings-view" role="tabpanel" aria-labelledby={`standings-tab-${view}`}>
        {!data && !message ? (
          <p
            role="status"
            className="border border-border bg-card px-4 py-6 text-sm text-muted-foreground"
          >
            Loading standings…
          </p>
        ) : null}
        {data && view === 'past' ? (
          <StandingsPastSeasons leagueId={leagueId} currentUserId={currentUserId} />
        ) : data && data.teams.length === 0 ? (
          <EmptyState
            message="Standings appear once teams join the league."
            className="border border-border bg-card"
          />
        ) : data ? (
          view === 'ladder' && isPreseason ? (
            <StandingsPreseason
              data={data}
              league={league}
              managerNames={new Map(members.map(({ id, managerName }) => [id, managerName ?? '']))}
            />
          ) : view === 'ladder' ? (
            <StandingsLadder data={data} leagueId={leagueId} />
          ) : view === 'race' ? (
            <StandingsRace data={data} />
          ) : view === 'finals' ? (
            <StandingsFinalsBracket data={data} leagueId={leagueId} />
          ) : (
            <StandingsResults data={data} leagueId={leagueId} />
          )
        ) : null}
      </div>
    </section>
  );
}

/** Games or categories behind the last finals place, e.g. "1.5 games". */
function gamesToFinals(data: StandingsData, rank: number): string {
  const cutoff = data.teams[data.finalsTeams - 1];
  const team = data.teams[rank - 1];
  if (!cutoff || !team) return '';
  const games = (cutoff.wins - team.wins + (team.losses - cutoff.losses)) / 2;
  if (games <= 0) return 'level on wins but';
  const isEachCategory = data.scoringMode === 'H2H_EACH_CATEGORY';
  const unit = isEachCategory
    ? games === 1
      ? 'category'
      : 'categories'
    : games === 1
      ? 'game'
      : 'games';
  return `${Number.isInteger(games) ? games : games.toFixed(1)} ${unit}`;
}
