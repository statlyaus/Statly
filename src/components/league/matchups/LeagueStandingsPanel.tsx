'use client';

import { useSearchParams } from 'next/navigation';

import { AroundTheLeague } from '@/components/league/standings/AroundTheLeague';
import { currentRoundOf, otherFixturesOf } from '@/components/league/standings/roundFixtures';
import { StandingsFinalsBracket } from '@/components/league/standings/StandingsFinalsBracket';
import { StandingsLadder } from '@/components/league/standings/StandingsLadder';
import { StandingsPastSeasons } from '@/components/league/standings/StandingsPastSeasons';
import { StandingsPreseason } from '@/components/league/standings/StandingsPreseason';
import { StandingsPreseasonSide } from '@/components/league/standings/StandingsPreseasonSide';
import { StandingsRace } from '@/components/league/standings/StandingsRace';
import { StandingsResults } from '@/components/league/standings/StandingsResults';
import {
  openStandingsView,
  readStandingsView,
  type StandingsView,
} from '@/components/league/standings/standingsAddress';
import { seasonStarted } from '@/components/league/standings/standingsFormat';
import type { LeagueStandings } from '@/components/league/useLeagueStandings';
import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, focusInset } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { League, LeagueMember } from '@/types/leagues';

interface LeagueStandingsPanelProps {
  league: League;
  members: readonly LeagueMember[];
  currentUserId?: string;
  standings: LeagueStandings;
}

const VIEWS: Array<{ id: StandingsView; label: string }> = [
  { id: 'ladder', label: 'Ladder' },
  { id: 'race', label: 'Race' },
  { id: 'results', label: 'Results' },
  { id: 'finals', label: 'Finals' },
];
const CARD = 'overflow-hidden rounded-cut-float border border-border bg-card';
const PAST_SEASONS_VIEW = { id: 'past', label: 'Past seasons' } as const;

/** The tab strip scrolls sideways on phones, where the last tab starts half hidden. */
function scrollTabIntoView(tab: HTMLElement) {
  tab.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function LeagueStandingsPanel({
  league,
  members,
  currentUserId,
  standings,
}: LeagueStandingsPanelProps) {
  const leagueId = league.id;
  const { data, message, retry } = standings;
  const chosenView = readStandingsView(useSearchParams());

  // The panel can move to a league that has no past seasons.
  const view = chosenView === 'past' && !data?.hasPastSeasons ? 'ladder' : chosenView;
  const views = data?.hasPastSeasons ? [...VIEWS, PAST_SEASONS_VIEW] : VIEWS;
  const isPreseason = data !== null && !seasonStarted(data);
  const round = data ? currentRoundOf(data) : null;
  const otherGames = data && !isPreseason ? otherFixturesOf(data, round) : [];
  const aside =
    !data || view !== 'ladder' || data.teams.length === 0 ? null : isPreseason ? (
      <StandingsPreseasonSide data={data} league={league} />
    ) : round !== null && otherGames.length > 0 ? (
      <AroundTheLeague
        fixtures={otherGames}
        round={round}
        isLive={data.liveRound !== null}
        leagueId={leagueId}
      />
    ) : null;
  // Past seasons is made of its own cards, so they sit under the views instead of inside the card.
  const hasOwnCards = view === 'past';

  return (
    <section className="space-y-4" aria-labelledby="league-standings-heading">
      <h2 id="league-standings-heading" className="heading-section text-foreground">
        Standings
      </h2>

      <div
        className={cn('grid items-start gap-6', aside && 'xl:grid-cols-[minmax(0,1fr)_19.5rem]')}
      >
        <div className={cn('min-w-0', hasOwnCards ? 'space-y-4' : CARD)}>
          <div
            role="tablist"
            aria-label="Standings view"
            className={cn(
              'flex gap-1 overflow-x-auto overscroll-x-contain px-2 [scrollbar-width:thin]',
              hasOwnCards ? CARD : 'border-b border-border'
            )}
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
                className={`min-h-12 shrink-0 border-b-[3px] px-3 text-sm font-semibold ${focusInset} ${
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
            <div role="alert" className="px-5 py-4 text-sm">
              <p>{message}</p>
              <button type="button" onClick={retry} className={buttonStyles({ className: 'mt-2' })}>
                Try again
              </button>
            </div>
          ) : null}

          <div id="standings-view" role="tabpanel" aria-labelledby={`standings-tab-${view}`}>
            {!data && !message ? (
              <p role="status" className="px-5 py-6 text-sm text-muted-foreground">
                Loading standings…
              </p>
            ) : null}
            {data && view === 'past' ? (
              <StandingsPastSeasons leagueId={leagueId} currentUserId={currentUserId} />
            ) : data && data.teams.length === 0 ? (
              <EmptyState message="Standings appear once teams join the league." />
            ) : data ? (
              view === 'ladder' && isPreseason ? (
                <StandingsPreseason
                  data={data}
                  leagueId={leagueId}
                  managerNames={
                    new Map(members.map(({ id, managerName }) => [id, managerName ?? '']))
                  }
                />
              ) : view === 'ladder' ? (
                <StandingsLadder data={data} leagueId={leagueId} />
              ) : view === 'race' ? (
                <StandingsRace data={data} />
              ) : view === 'finals' ? (
                <StandingsFinalsBracket data={data} leagueId={leagueId} />
              ) : (
                <StandingsResults data={data} leagueId={leagueId} currentUserId={currentUserId} />
              )
            ) : null}
          </div>
        </div>
        {aside}
      </div>
    </section>
  );
}
