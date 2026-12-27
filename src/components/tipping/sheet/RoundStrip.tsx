'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactElement } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { roundIn, roundName, shortRoundName } from '@/components/aflFixture/roundNames';
import {
  buttonStyles,
  chipStyles,
  fieldStyles,
  focusInset,
  noTilt,
} from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { TippingRoundSummary } from '@/server/tipping/readModels';

interface RoundStripProps {
  readonly season: number;
  readonly round: number;
  readonly rounds: readonly number[];
  readonly lastHomeAwayRound?: number | null;
  readonly summaries?: readonly TippingRoundSummary[];
  readonly basePath?: string;
  /** Keeps every link on this comp's own tips. */
  readonly compId?: string;
  /** Where the round picker goes, when the page has to ask something first. */
  readonly onJump?: (href: string) => void;
}

export function RoundStrip({
  season,
  round,
  rounds,
  lastHomeAwayRound,
  summaries,
  basePath = '/tipping/play',
  compId,
  onJump,
}: RoundStripProps): ReactElement {
  const router = useRouter();
  const nameOf = (r: number) => roundName(roundIn(r, lastHomeAwayRound));
  const roundIndex = rounds.indexOf(round);
  const previous = roundIndex > 0 ? rounds[roundIndex - 1] : null;
  const next = roundIndex >= 0 && roundIndex < rounds.length - 1 ? rounds[roundIndex + 1] : null;
  const summaryByRound = new Map((summaries ?? []).map((s) => [s.round, s]));

  const hrefFor = (r: number) =>
    `${basePath}?season=${season}&round=${r}${compId ? `&comp=${compId}` : ''}`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Rounds" className="flex flex-wrap items-center gap-2">
          {previous !== null ? (
            <Link
              href={hrefFor(previous)}
              className={buttonStyles({ variant: 'outline', size: 'sm' })}
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>{nameOf(previous)}</span>
            </Link>
          ) : null}
          {rounds.length > 1 ? (
            <select
              aria-label="Jump to round"
              value={round}
              onChange={(event) => {
                const href = hrefFor(Number(event.target.value));
                if (onJump) onJump(href);
                else router.push(href);
              }}
              className={cn(fieldStyles({ size: 'sm' }), 'w-auto min-w-36 text-base sm:text-sm')}
            >
              {rounds.map((r) => (
                <option key={r} value={r}>
                  {nameOf(r)}
                </option>
              ))}
            </select>
          ) : null}
          {next !== null ? (
            <Link href={hrefFor(next)} className={buttonStyles({ variant: 'outline', size: 'sm' })}>
              <span>{nameOf(next)}</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          ) : null}
        </nav>
      </div>

      {rounds.length > 1 ? (
        <div
          role="navigation"
          aria-label="Season rounds"
          className="flex gap-1.5 overflow-x-auto border border-border bg-card p-1.5"
        >
          {rounds.map((r) => {
            const summary = summaryByRound.get(r);
            const active = r === round;
            const allTipped =
              summary !== undefined &&
              summary.totalMatches > 0 &&
              summary.tippedCount >= summary.totalMatches;
            const subText = summary
              ? summary.complete
                ? `${summary.correctCount}/${summary.totalMatches}`
                : summary.tippedCount > 0
                  ? `${summary.tippedCount}/${summary.totalMatches}`
                  : '–'
              : null;

            return (
              <Link
                key={r}
                href={hrefFor(r)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  chipStyles({ picked: active }),
                  noTilt,
                  focusInset,
                  'min-w-[3.25rem] shrink-0 flex-col justify-center gap-0.5 px-2.5 py-1 text-center',
                  !active && summary?.isCurrent && 'border-foreground bg-muted',
                  !active && !summary?.isCurrent && allTipped && 'border-border bg-muted/60',
                  !active && !summary?.isCurrent && !allTipped && 'border-border bg-card'
                )}
              >
                <span className="flex items-center gap-0.5 font-display text-xs font-extrabold leading-tight">
                  <span>{shortRoundName(roundIn(r, lastHomeAwayRound))}</span>
                  {summary?.isJoker ? (
                    <span
                      title="Joker round (2x points)"
                      className="font-display text-[0.6875rem] font-black"
                    >
                      2×
                    </span>
                  ) : null}
                </span>
                {subText !== null ? (
                  <span
                    className={cn(
                      'font-sans text-[0.6875rem] tabular-nums leading-tight',
                      active ? 'text-warning-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {subText}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
