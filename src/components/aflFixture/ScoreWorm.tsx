'use client';

import { useState, type PointerEvent, type ReactElement } from 'react';

import { focusOutline } from '@/components/ui/controlStyles';
import {
  biggestLeads,
  scoreAt,
  type Quarter,
  type ScoreChange,
  type ScoreWorm as Worm,
} from '@/lib/aflScoreTimeline';
import { cn } from '@/lib/utils';

const GOAL = 6;
/** So that a match with a goal in it is not drawn as a thrashing. */
const LEAST_LEAD = 12;
const GRID_STEPS = [10, 20, 40, 80];

const ENDS: Record<Quarter, { short: string; name: string }> = {
  1: { short: 'QT', name: 'Quarter time' },
  2: { short: 'HT', name: 'Half time' },
  3: { short: '3QT', name: 'Three-quarter time' },
  4: { short: 'FT', name: 'Full time' },
};

const marginOf = (score: ScoreChange) => score.homePoints - score.awayPoints;

function leadText(home: string, away: string, margin: number): string {
  if (margin === 0) return 'Scores level';
  return `${margin > 0 ? home : away} by ${Math.abs(margin)}`;
}

/** What to say until a moment is picked. */
function summary(home: string, away: string, worm: Worm): string {
  if (!worm.fromStart) {
    const { clock } = worm.points[0];
    return clock
      ? `The score was not recorded before ${clock}`
      : 'The start of the match was not recorded';
  }
  const leads = biggestLeads(worm);
  if (leads.home > 0 && leads.away > 0) {
    return `${home} led by up to ${leads.home}, ${away} by up to ${leads.away}`;
  }
  if (leads.home === 0 && leads.away === 0) return 'Scores level';
  return leads.home > 0
    ? `${home} led by up to ${leads.home}`
    : `${away} led by up to ${leads.away}`;
}

/** The margin as a filled step line, home above the middle and away below it. */
function area(worm: Worm, y: (margin: number) => number, side: 1 | -1): string {
  const zero = y(0);
  const part = (score: ScoreChange) => y(side * Math.max(0, side * marginOf(score)));
  const [first] = worm.points;
  let path = `M${worm.fromStart ? 0 : first.percentComplete} ${zero}`;
  for (const point of worm.points) path += `H${point.percentComplete}V${part(point)}`;
  return `${path}H${worm.end}V${zero}Z`;
}

/** Who was in front, and by how much, through the match. */
export function ScoreWorm({
  home,
  away,
  worm,
}: {
  readonly home: string;
  readonly away: string;
  readonly worm: Worm;
}): ReactElement {
  const [at, setAt] = useState<number | null>(null);
  const leads = biggestLeads(worm);
  const top = Math.max(LEAST_LEAD, leads.home) * 1.08;
  const bottom = Math.max(LEAST_LEAD, leads.away) * 1.08;
  const y = (margin: number) => ((top - margin) / (top + bottom)) * 100;
  const step = GRID_STEPS.find((size) => (top + bottom) / size <= 6) ?? 80;
  const grid: number[] = [];
  for (let line = -Math.floor(bottom / step) * step; line <= top; line += step) grid.push(line);

  const start = worm.fromStart ? 0 : worm.points[0].percentComplete;
  const place = at === null ? null : Math.min(worm.end, Math.max(start, at));
  const shown = place === null ? null : scoreAt(worm, place);
  const moment = shown
    ? [
        shown.clock ?? 'Start',
        `${home} ${shown.homePoints}, ${away} ${shown.awayPoints}`,
        leadText(home, away, marginOf(shown)),
      ]
    : null;
  const follow = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(Math.round(((event.clientX - box.left) / box.width) * 100));
  };

  return (
    <div className="font-sans text-sm">
      <p className="min-h-11 tabular-nums text-muted-foreground sm:min-h-6">
        {moment ? (
          <span className="flex flex-wrap gap-x-4">
            <span>{moment[0]}</span>
            <span className="font-semibold text-foreground">{moment[1]}</span>
            <span>{moment[2]}</span>
          </span>
        ) : (
          summary(home, away, worm)
        )}
      </p>
      <div className="mt-3 grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-2">
        <span />
        <span className="font-display font-bold text-primary">{home} in front</span>
        <span />
        <span aria-hidden="true" className="relative h-6 text-xs text-muted-foreground">
          {([1, 2, 3] as const).map((quarter) => (
            <span
              key={quarter}
              className="absolute bottom-1 -translate-x-1/2"
              style={{ left: `${quarter * 25}%` }}
            >
              {ENDS[quarter].short}
            </span>
          ))}
        </span>
        <div aria-hidden="true" className="relative text-right text-xs tabular-nums">
          {grid.map((line) => (
            <span
              key={line}
              className="absolute right-0 -translate-y-1/2 text-muted-foreground"
              style={{ top: `${y(line)}%` }}
            >
              {Math.abs(line)}
            </span>
          ))}
        </div>
        <div
          className="relative h-56 border-x border-border sm:h-72"
          onPointerMove={follow}
          onPointerLeave={(event) => event.pointerType === 'mouse' && setAt(null)}
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full"
          >
            {grid.map((line) => (
              <line
                key={line}
                x1="0"
                x2="100"
                y1={y(line)}
                y2={y(line)}
                vectorEffect="non-scaling-stroke"
                className="stroke-border"
              />
            ))}
            <path d={area(worm, y, 1)} className="fill-primary" />
            <path d={area(worm, y, -1)} className="fill-foreground" />
            {[25, 50, 75].map((line) => (
              <line
                key={line}
                x1={line}
                x2={line}
                y1="0"
                y2="100"
                vectorEffect="non-scaling-stroke"
                className="stroke-muted-foreground"
                strokeDasharray="2 3"
              />
            ))}
            <line
              x1="0"
              x2="100"
              y1={y(0)}
              y2={y(0)}
              vectorEffect="non-scaling-stroke"
              className="stroke-foreground"
            />
          </svg>
          {place !== null && shown ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-0 w-px bg-foreground"
              style={{ left: `${place}%` }}
            >
              <span
                className="absolute left-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground"
                style={{ top: `${y(marginOf(shown))}%` }}
              />
            </span>
          ) : null}
          {/* Drawn by the marks above; this is what a finger drags and the arrow keys move. */}
          <input
            type="range"
            min={0}
            max={100}
            value={place ?? worm.end}
            onChange={(event) => setAt(Number(event.target.value))}
            onFocus={() => setAt((now) => now ?? worm.end)}
            onBlur={() => setAt(null)}
            aria-label="Score through the match"
            aria-valuetext={
              moment?.join('. ') ?? leadText(home, away, marginOf(worm.points.at(-1)!))
            }
            className={cn(
              'absolute inset-0 size-full cursor-crosshair touch-pan-y appearance-none bg-transparent [&::-moz-range-thumb]:opacity-0 [&::-webkit-slider-thumb]:opacity-0',
              focusOutline
            )}
          />
        </div>
        <span />
        <span className="pt-1.5 font-display font-bold text-foreground">{away} in front</span>
      </div>
    </div>
  );
}

function QuarterCell({
  points,
  goals,
}: {
  readonly points: number;
  readonly goals: number | null;
}): ReactElement {
  return (
    <>
      <span className="block text-lg font-bold leading-tight text-foreground">{points}</span>
      {goals !== null ? (
        <span className="block text-xs text-muted-foreground">
          <span className="sr-only">goals and behinds </span>
          {goals}.{points - goals * GOAL}
        </span>
      ) : null}
    </>
  );
}

/** Each side's score at the end of each quarter so far. */
export function QuarterScores({
  home,
  away,
  worm,
}: {
  readonly home: string;
  readonly away: string;
  readonly worm: Worm;
}): ReactElement | null {
  if (worm.quarters.every(({ score }) => score === null)) return null;
  const sides = [
    { club: home, points: 'homePoints', goals: 'homeGoals' },
    { club: away, points: 'awayPoints', goals: 'awayGoals' },
  ] as const;
  return (
    <table className="w-full table-fixed border-collapse font-display tabular-nums">
      <caption className="sr-only">Score at the end of each quarter</caption>
      <thead>
        <tr className="border-b-[1.5px] border-foreground text-sm">
          <th scope="col" className="w-2/5 pb-2 text-left">
            <span className="sr-only">Club</span>
          </th>
          {worm.quarters.map(({ quarter }) => (
            <th key={quarter} scope="col" className="pb-2 text-right font-semibold">
              <abbr title={ENDS[quarter].name} className="no-underline">
                {ENDS[quarter].short}
              </abbr>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sides.map(({ club, points, goals }) => (
          <tr key={club} className="border-b border-border last:border-b-0">
            <th scope="row" className="py-2.5 pr-2 text-left text-sm font-bold sm:text-base">
              {club}
            </th>
            {worm.quarters.map(({ quarter, score }) => (
              <td key={quarter} className="py-2.5 text-right align-top">
                {score ? (
                  <QuarterCell points={score[points]} goals={score[goals]} />
                ) : (
                  <span className="text-lg leading-tight text-muted-foreground">
                    <span aria-hidden="true">–</span>
                    <span className="sr-only">Not recorded</span>
                  </span>
                )}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
