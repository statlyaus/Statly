import type { ReactElement } from 'react';

import { ClubSquare } from '@/components/ui/ClubSquare';
import { badgeStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { GauntletHistoryEntry } from '@/server/tipping/gauntletView';

import { shortRoundLabel } from '../tippingFormat';
import { count, signedMargin, type PlayableGauntlet } from './gauntletCopy';
import { card, heading, smallText } from './gauntletStyles';

/** Rounds the chart shows from the start, so an early Gauntlet does not fill the card. */
const SHOWN_ROUNDS = 12;
/** The most columns that hold a club square and its abbreviation, at md and from lg. */
const MD_COLUMNS = 12;
const LG_COLUMNS = 16;

/** The club, or in words why there is none: a winner's pick whose match moved was never shown. */
function RoundClub({ entry }: { readonly entry: GauntletHistoryEntry }): ReactElement {
  if (entry.club) return <ClubSquare club={entry.club} />;
  if (entry.outcome === 'moved') return <>Moved</>;
  if (entry.outcome === 'void') return <>Void</>;
  return <>No pick</>;
}

function RoundMargin({ entry }: { readonly entry: GauntletHistoryEntry }): ReactElement | null {
  if (entry.outcome === 'lost') {
    return <span className={badgeStyles({ tone: 'loss', size: 'xs' })}>L {entry.margin}</span>;
  }
  if (entry.outcome === 'drew') {
    return <span className={badgeStyles({ tone: 'draw', size: 'xs' })}>D</span>;
  }
  const text =
    entry.outcome === 'won'
      ? signedMargin(entry)
      : entry.outcome === 'void'
        ? 'Void'
        : entry.outcome === 'moved'
          ? 'Moved'
          : null;
  return text ? (
    <span className="font-sans text-xs font-semibold tabular-nums text-foreground">{text}</span>
  ) : null;
}

/** Players left after each round, with one player's picks beside the bars. */
export function PlayersLeft({
  view,
  history,
  note,
  narrow = false,
}: {
  readonly view: PlayableGauntlet;
  readonly history: readonly GauntletHistoryEntry[];
  readonly note: string;
  /** In the side column it is always a list of rows. */
  readonly narrow?: boolean;
}): ReactElement | null {
  const decided = view.leftAfter;
  const lastDecided = decided.at(-1)?.round;
  if (lastDecided === undefined) return null;

  const lastShown = Math.max(
    lastDecided,
    Math.min(view.lastRound ?? lastDecided, view.firstRound + SHOWN_ROUNDS - 1)
  );
  const rounds = Array.from(
    { length: lastShown - view.firstRound + 1 },
    (_, index) => view.firstRound + index
  );
  const columns =
    narrow || rounds.length > LG_COLUMNS ? null : rounds.length > MD_COLUMNS ? 'lg' : 'md';
  const leftByRound = new Map(decided.map((entry) => [entry.round, entry.left]));
  const pickByRound = new Map(history.map((entry) => [entry.round, entry]));
  const most = Math.max(1, view.entrants);

  return (
    <section aria-labelledby="players-left-heading" className={card}>
      <h2 id="players-left-heading" className={heading}>
        Players left
      </h2>
      <p className={cn(smallText, 'mt-1')}>{note}</p>

      {columns ? (
        <ol
          className={cn('mt-6 hidden gap-x-2', columns === 'md' ? 'md:grid' : 'lg:grid')}
          style={{ gridTemplateColumns: `repeat(${rounds.length}, minmax(0, 1fr))` }}
        >
          {rounds.map((round) => {
            const left = leftByRound.get(round);
            const entry = left === undefined ? undefined : pickByRound.get(round);
            return (
              <li
                key={round}
                aria-hidden={left === undefined ? true : undefined}
                className="flex min-w-0 flex-col items-center"
              >
                <div
                  className={cn(
                    'flex h-32 w-full flex-col justify-end border-b-2',
                    left === undefined ? 'border-dashed border-border' : 'border-foreground'
                  )}
                >
                  {left !== undefined ? (
                    <>
                      <span className="mb-1 text-center font-sans text-sm font-bold tabular-nums text-foreground">
                        {count(left)}
                        <span className="sr-only"> left after</span>
                      </span>
                      <span
                        aria-hidden="true"
                        className="block w-full bg-primary"
                        style={{ height: `${(left / most) * 100}px` }}
                      />
                    </>
                  ) : null}
                </div>
                <span
                  className={cn(
                    'mt-2 font-display text-xs font-bold',
                    left === undefined ? 'text-muted-foreground' : 'text-foreground'
                  )}
                >
                  {shortRoundLabel(round)}
                </span>
                {entry ? (
                  <span className="mt-2 font-display text-xs font-bold">
                    <RoundClub entry={entry} />
                  </span>
                ) : null}
                {entry?.club ? (
                  <span className="mt-1">
                    <RoundMargin entry={entry} />
                  </span>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : null}

      <ol
        className={cn(
          'mt-4 space-y-2',
          columns === 'md' && 'md:hidden',
          columns === 'lg' && 'lg:hidden'
        )}
      >
        {decided.map(({ round, left }) => {
          const entry = pickByRound.get(round);
          return (
            <li
              key={round}
              className="grid grid-cols-[2rem_minmax(0,1fr)_3.75rem_2.75rem] items-center gap-2"
            >
              <span className="font-display text-xs font-bold">{shortRoundLabel(round)}</span>
              <span className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-5 bg-primary"
                  style={{ width: `${(left / most) * 78}%` }}
                />
                <span className="font-sans text-sm font-bold tabular-nums">
                  {count(left)}
                  <span className="sr-only"> left</span>
                </span>
              </span>
              <span className="whitespace-nowrap font-display text-xs font-bold">
                {entry ? <RoundClub entry={entry} /> : null}
              </span>
              <span className="text-right">
                {entry?.club ? <RoundMargin entry={entry} /> : null}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
