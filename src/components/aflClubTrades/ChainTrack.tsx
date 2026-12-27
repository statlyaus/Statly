'use client';

import { useEffect, useRef, type CSSProperties } from 'react';

import { clubStyle, nameList } from '@/components/aflTradeStory/tradePageModel';
import { focusInset } from '@/components/ui/controlStyles';
import { preferredScrollBehavior } from '@/lib/motionPreference';

import { ClubJumper } from './ClubJumper';
import type { ClubChain, ClubTrade } from './clubTradesModel';

/**
 * Paper cannot scroll sideways. A chain of more than FULL_SIZE trades prints at the phone's size. One
 * of more than ONE_ROW wraps, and leaves out the links, which only join trades in one row.
 */
const FULL_SIZE = 6;
const ONE_ROW = 13;

/**
 * A chain's trades in a row, joined by the picks that passed between them. A link to the next trade
 * runs along the row and a longer one arcs over it. A long chain scrolls sideways on a phone.
 */
export function ChainTrack({
  chain,
  steps,
  step,
  onStep,
}: {
  chain: ClubChain;
  steps: readonly ClubTrade[];
  step: number;
  onStep: (step: number) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const count = steps.length;
  useEffect(() => {
    const box = track.current;
    if (!box || box.scrollWidth <= box.clientWidth) return;
    const left = ((Math.min(step, count - 1) + 0.5) / count) * box.scrollWidth;
    box.scrollTo({ left: left - box.clientWidth / 2, behavior: preferredScrollBehavior() });
  }, [step, count]);

  const x = (at: number) => ((at + 0.5) / count) * 100;
  const links = chain.links.map(({ from, to }) => ({
    from: chain.tradeIds.indexOf(from),
    to: chain.tradeIds.indexOf(to),
  }));
  const small = count > FULL_SIZE;
  const wraps = count > ONE_ROW;
  const furthest = Math.max(...links.map(({ from, to }) => to - from));
  return (
    <div
      ref={track}
      className="mt-8 overflow-x-auto pt-1 max-sm:-mx-4 max-sm:px-4 print:overflow-visible"
    >
      <div
        className="relative min-w-[calc(var(--steps)*3rem)] sm:min-w-[calc(var(--steps)*6rem)] print:min-w-0"
        style={{ '--steps': count } as CSSProperties}
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className={`block w-full overflow-visible ${furthest > 1 ? 'h-20' : 'h-4'} ${wraps ? 'print:hidden' : ''}`}
        >
          {links.map(({ from, to }) => {
            const lit = to <= step;
            // A cubic reaches three quarters of the way to its control points.
            const peak = 100 - (120 * (to - from)) / furthest;
            return (
              <path
                key={`${from}-${to}`}
                d={
                  to - from > 1
                    ? `M${x(from)} 100C${x(from)} ${peak} ${x(to)} ${peak} ${x(to)} 100`
                    : `M${x(from)} 100L${x(to)} 100`
                }
                fill="none"
                stroke="currentColor"
                strokeOpacity={lit ? 1 : 0.35}
                strokeWidth={lit ? 4 : 2}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>
        <ol className={`relative -mt-[7px] flex ${wraps ? 'print:flex-wrap' : ''}`}>
          {steps.map((trade, at) => {
            const names = trade.clubs.map(({ name }) => name);
            const on = at === step;
            return (
              <li
                key={trade.id}
                className={`min-w-0 flex-1 ${wraps ? 'print:w-14 print:flex-none' : ''}`}
              >
                <button
                  type="button"
                  aria-current={on ? 'step' : undefined}
                  onClick={() => onStep(at)}
                  className={`flex w-full cursor-pointer flex-col items-center pb-2 ${focusInset}`}
                >
                  <span
                    aria-hidden="true"
                    className={`size-3.5 border-[3px] border-foreground ${at <= step ? 'bg-foreground' : 'bg-background'}`}
                  />
                  <span
                    aria-hidden="true"
                    className={`mt-2 flex justify-center motion-safe:transition-[scale] motion-safe:duration-300 ${on ? 'scale-110' : ''}`}
                  >
                    {names.slice(0, 2).map((name, jumper) => (
                      <ClubJumper
                        key={name}
                        clubName={name}
                        sizes="64px"
                        className={`w-8 sm:w-16 ${small ? 'print:w-8' : ''} ${jumper > 0 ? `-ml-5 sm:-ml-8 ${small ? 'print:-ml-5' : ''}` : ''}`}
                      />
                    ))}
                  </span>
                  {/* The button's name is what it shows, so voice control can press it by its words. */}
                  <span className="mt-2.5 px-1 text-center font-display text-xs leading-tight sm:text-sm">
                    <span className="sr-only">{`Trade ${at + 1} of ${count}, `}</span>
                    <span
                      className={`mb-1 block tabular-nums ${on ? 'font-bold underline decoration-2 underline-offset-4' : 'text-muted-foreground'}`}
                    >
                      {trade.year}
                    </span>{' '}
                    {names.map((name) => (
                      <span key={name} className="block font-bold">
                        <span className={`sm:hidden ${small ? 'print:inline' : ''}`}>
                          {clubStyle(name).abbreviation}{' '}
                        </span>
                        <span className={`max-sm:hidden ${small ? 'print:hidden' : ''}`}>
                          {name}{' '}
                        </span>
                      </span>
                    ))}
                    <span className="sr-only sm:hidden">{`with ${nameList(names)}`}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}
