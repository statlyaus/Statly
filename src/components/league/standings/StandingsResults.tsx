'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';

import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { LiveTag } from './LiveTag';
import { latestRoundOf, roundResultsOf } from './roundFixtures';
import { StandingsIdleRow, StandingsResultRow } from './StandingsResultRow';
import { seasonStarted, type StandingsData } from './standingsFormat';

/** One round at a time: who played who, the categories each won, and every category inside. */
export function StandingsResults({
  data,
  leagueId,
  currentUserId,
}: {
  data: StandingsData;
  leagueId: string;
  currentUserId?: string;
}): React.JSX.Element {
  const [picked, setPicked] = useState<number | null>(null);
  const indexOf = (round: number | null) =>
    data.rounds.findIndex((candidate) => candidate.round === round);
  const index = indexOf(picked) >= 0 ? indexOf(picked) : indexOf(latestRoundOf(data));
  const shown = data.rounds[index];

  if (!shown) return <EmptyState message="Results appear once the fixture is published." />;

  const { fixtures, idle } = roundResultsOf(data, shown.round);
  const showRecord = seasonStarted(data);
  const step = (by: number) => setPicked(data.rounds[index + by]?.round ?? shown.round);
  const stepButton = cn(buttonStyles(), 'size-11 px-0');

  return (
    <section aria-labelledby="results-round-heading">
      <header className="flex items-center justify-between gap-4 border-b border-border px-6 py-3.5 max-md:px-3 max-md:py-2.5">
        <div className="flex items-center gap-3" aria-live="polite">
          <h3 id="results-round-heading" className="heading-card text-[1.375rem] text-foreground">
            Round {shown.round}
          </h3>
          {shown.status === 'LIVE' ? <LiveTag /> : null}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            aria-label="Previous round"
            disabled={index === 0}
            onClick={() => step(-1)}
            className={stepButton}
          >
            <ChevronLeft aria-hidden="true" className="size-5" />
          </button>
          <button
            type="button"
            aria-label="Next round"
            disabled={index === data.rounds.length - 1}
            onClick={() => step(1)}
            className={stepButton}
          >
            <ChevronRight aria-hidden="true" className="size-5" />
          </button>
        </div>
      </header>
      <ul>
        {fixtures.map((fixture) => (
          <StandingsResultRow
            key={fixture.game.matchupId ?? `${shown.round}-${fixture.team.memberId}`}
            fixture={fixture}
            leagueId={leagueId}
            currentUserId={currentUserId}
            showRecord={showRecord}
            opensFirst={fixture.team.memberId === data.viewerMemberId}
            scoresVersion={data}
          />
        ))}
        {idle.map((entry) => (
          <StandingsIdleRow
            key={`${shown.round}-${entry.team.memberId}`}
            idle={entry}
            showRecord={showRecord}
          />
        ))}
      </ul>
    </section>
  );
}
