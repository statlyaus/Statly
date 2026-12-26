'use client';

import type { ReactElement } from 'react';

import { alertStyles } from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { cn } from '@/lib/utils';
import type { GauntletView } from '@/server/tipping/gauntletView';

import { ClubPicker } from './gauntlet/ClubPicker';
import { FinalStandings } from './gauntlet/FinalStandings';
import {
  aheadRound,
  canPickNow,
  isPlayable,
  nextGauntletText,
  waitingText,
  type PlayableGauntlet,
} from './gauntlet/gauntletCopy';
import { GauntletHeader } from './gauntlet/GauntletHeader';
import { GauntletRules } from './gauntlet/GauntletRules';
import { smallText } from './gauntlet/gauntletStyles';
import { PlayersLeft } from './gauntlet/PlayersLeft';
import { RoundPicks } from './gauntlet/RoundPicks';
import { StillIn } from './gauntlet/StillIn';
import { WinnerPanel } from './gauntlet/WinnerPanel';
import { YourPick } from './gauntlet/YourPick';

const LEFT_NOTE = 'How many were still in after each round.';
const YOUR_NOTE = 'How many were still in after each round, with your pick and margin.';

function Finished({ view }: { readonly view: PlayableGauntlet }): ReactElement | null {
  const { result } = view;
  if (!result) return null;
  const youWon = result.winners.some((winner) => winner.isYou);
  return (
    <>
      <WinnerPanel view={view} result={result} />
      <PlayersLeft
        view={view}
        history={result.winnerHistory}
        note={
          youWon
            ? YOUR_NOTE
            : result.winnerHistory.length === 0
              ? LEFT_NOTE
              : `How many were still in after each round, with ${result.winners[0]?.name}’s pick and margin.`
        }
      />
      <FinalStandings view={view} />
      <p className={smallText}>{nextGauntletText(view)}</p>
    </>
  );
}

/** Out, or never in: the pool to follow. */
function Watching({ view }: { readonly view: PlayableGauntlet }): ReactElement {
  if (view.entrants === 0) {
    return (
      <EmptyState
        title="Nobody entered this Gauntlet"
        headingLevel={2}
        message={nextGauntletText(view, 'The next one')}
      />
    );
  }
  return (
    <>
      <PlayersLeft
        view={view}
        history={view.history}
        note={view.phase === 'out' ? YOUR_NOTE : LEFT_NOTE}
      />
      {view.roundUnderWay ? <RoundPicks view={view} /> : <StillIn view={view} showPicks />}
    </>
  );
}

function Picking({ view }: { readonly view: PlayableGauntlet }): ReactElement {
  const started = view.shownRound !== null;
  const lastChance = view.roundUnderWay && view.pick === null;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0">
        <ClubPicker key={view.pickerRound} view={view} />
      </div>
      <div className="min-w-0 space-y-6">
        {started ? (
          <>
            {lastChance ? null : <StillIn view={view} />}
            <PlayersLeft view={view} history={view.history} note={YOUR_NOTE} narrow />
          </>
        ) : (
          <GauntletRules view={view} open />
        )}
      </div>
    </div>
  );
}

/** Nothing left to pick this round. On phones the viewer's own pick comes first. */
function Waiting({ view }: { readonly view: PlayableGauntlet }): ReactElement {
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:grid-rows-[auto_1fr]">
      <div className="min-w-0 empty:hidden lg:col-start-2">
        <YourPick view={view} />
      </div>
      <div className="min-w-0 lg:col-start-1 lg:row-span-2 lg:row-start-1">
        {view.roundUnderWay ? <RoundPicks view={view} /> : <StillIn view={view} showPicks />}
      </div>
      <div className="min-w-0 empty:hidden lg:col-start-2">
        <PlayersLeft view={view} history={view.history} note={YOUR_NOTE} narrow />
      </div>
    </div>
  );
}

export function GauntletBoard({ view }: { readonly view: GauntletView }): ReactElement {
  if (!isPlayable(view)) {
    return (
      <EmptyState
        title="No Gauntlet fixture yet"
        headingLevel={1}
        message={`The ${view.season} AFL fixture is not loaded yet, so there is nothing to pick. The Gauntlet opens here once the AFL releases it.`}
      />
    );
  }
  if (view.phase === 'finished') {
    return (
      <div className="space-y-6">
        <Finished view={view} />
        <GauntletRules view={view} />
      </div>
    );
  }
  if (view.phase === 'deciding') {
    return (
      <div className="space-y-6">
        <GauntletHeader view={view} />
        <PlayersLeft
          view={view}
          history={view.history}
          note={view.history.length > 0 ? YOUR_NOTE : LEFT_NOTE}
        />
        <GauntletRules view={view} />
      </div>
    );
  }
  const picking =
    view.phase === 'entry' ||
    (view.phase === 'in' && (canPickNow(view) || aheadRound(view) !== null));
  const waiting = waitingText(view);
  return (
    <div className="space-y-6">
      <GauntletHeader view={view} />
      {waiting ? <p className={cn(alertStyles(), 'p-4 font-sans text-sm')}>{waiting}</p> : null}
      {picking ? (
        <Picking view={view} />
      ) : view.phase === 'in' ? (
        <Waiting view={view} />
      ) : (
        <Watching view={view} />
      )}
      {picking && view.shownRound === null ? null : <GauntletRules view={view} />}
    </div>
  );
}
