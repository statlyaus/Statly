import { useId, type ReactElement, type ReactNode } from 'react';

import type { GauntletResult } from '@/server/tipping/gauntletView';

import { count, countOf, howWonText, winnerNames, type PlayableGauntlet } from './gauntletCopy';

/** One hand-drawn stroke for each round survived, crossed in fives. */
function Tally({ rounds }: { readonly rounds: number }): ReactElement {
  const filterId = useId();
  const strokes: ReactNode[] = [];
  for (let index = 0; index < rounds; index += 1) {
    const left = Math.floor(index / 5) * 74;
    const place = index % 5;
    strokes.push(
      <path
        key={index}
        d={
          place < 4
            ? `M${left + 8 + place * 13} ${6 + (index % 3)} l${(index % 2) - 1} ${40 - (index % 2) * 2}`
            : `M${left} 38 L${left + 56} 13`
        }
      />
    );
  }
  return (
    <svg
      viewBox={`0 0 ${Math.ceil(rounds / 5) * 74} 52`}
      role="img"
      aria-label={`${countOf(rounds, 'round', 'rounds')} survived`}
      className="h-10 w-auto max-w-full text-warning md:h-12"
    >
      <defs>
        <filter id={filterId}>
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4" />
          <feDisplacementMap in="SourceGraphic" scale="3.2" />
        </filter>
      </defs>
      <g
        filter={`url(#${filterId})`}
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
      >
        {strokes}
      </g>
    </svg>
  );
}

const figure =
  'mt-3 font-display text-[2.5rem] font-black leading-none tracking-[-0.03em] text-foreground md:text-5xl';
const term = 'font-display text-xs font-bold text-muted-foreground';

export function WinnerPanel({
  view,
  result,
}: {
  readonly view: PlayableGauntlet;
  readonly result: GauntletResult;
}): ReactElement {
  return (
    <header className="ground-ink p-6 md:p-8">
      <h1 className="font-display text-base font-extrabold text-foreground">
        The Gauntlet {view.season}
      </h1>
      <div className="mt-6 grid gap-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-end">
        <div className="min-w-0">
          <p className="wrap-anywhere text-balance font-display text-5xl font-black leading-[0.95] tracking-[-0.05em] text-foreground md:text-7xl">
            {winnerNames(result.winners)} won
          </p>
          <p className="mt-4 max-w-[48ch] font-sans text-base leading-relaxed text-foreground">
            {howWonText(view, result)}
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-10 gap-y-6">
          <div>
            <dt className={term}>Rounds survived</dt>
            <dd className={result.roundsSurvived > 0 ? 'mt-3' : figure}>
              {result.roundsSurvived > 0 ? <Tally rounds={result.roundsSurvived} /> : 0}
            </dd>
          </div>
          <div>
            <dt className={term}>Margin</dt>
            <dd className={figure}>{count(result.margin)}</dd>
          </div>
        </dl>
      </div>
    </header>
  );
}
