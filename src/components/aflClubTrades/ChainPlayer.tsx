'use client';

import { useEffect, useRef, useState } from 'react';

import { formatSigned } from '@/components/aflTradeStory/tradePageModel';
import { buttonStyles, chipStyles } from '@/components/ui/controlStyles';
import { prefersReducedMotion } from '@/lib/motionPreference';

import type { AflTradeClubPageChain } from '@/server/aflTradeIntelligence/valuation/clubTradePage';

import { ChainSteps } from './ChainSteps';
import { ChainTrack } from './ChainTrack';
import { countWord, namedChains, type ClubTrade } from './clubTradesModel';
import { SectionHead } from './SectionHead';

const STEP_MS = 2600;
const COUNT_MS = 600;

/** Counts from the last number to this one, or jumps there under reduced motion. */
function useCount(target: number) {
  const [shown, setShown] = useState(target);
  const last = useRef(target);
  useEffect(() => {
    const from = last.current;
    const began = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const done = prefersReducedMotion() ? 1 : Math.min(1, Math.max(0, now - began) / COUNT_MS);
      last.current = from + (target - from) * (1 - (1 - done) ** 3);
      setShown(last.current);
      if (done < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return shown;
}

/**
 * The chains, played one trade at a time: the picks a club got in one trade and passed on in the
 * next, its running total, and what it had given up and ended up with once they were all used.
 */
export function ChainPlayer({
  club,
  chains,
  total: made,
  trades,
}: {
  club: string;
  /** The largest, which the page plays. */
  chains: readonly AflTradeClubPageChain[];
  /** How many chains the club has in all. */
  total: number;
  trades: readonly ClubTrade[];
}) {
  const named = namedChains(chains, trades);
  const [picked, setPicked] = useState(0);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const chain = named[picked]!;
  const steps = chain.tradeIds.map((id) => trades.find((trade) => trade.id === id)!);
  const last = steps.length;
  const done = step === last;
  const reached = steps.slice(0, step + 1);
  const total = done ? chain.net : reached.reduce((sum, { net }) => sum + net, 0);
  const starred = reached.some(({ provisional }) => provisional);
  const shown = useCount(total);

  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      setStep(step + 1);
      if (step + 1 >= last) setPlaying(false);
    }, STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, step, last]);

  const jump = (to: number) => {
    setPlaying(false);
    setStep(to);
  };
  const play = () => {
    if (done) setStep(0);
    setPlaying(!playing);
  };
  const naming =
    named.length === 1
      ? 'This chain is named after the player worth most to'
      : made > chains.length
        ? `These are the ${countWord(chains.length)} largest of ${made} chains, each named after the player worth most to`
        : `These ${countWord(named.length)} chains are named after the player worth most to`;

  return (
    <>
      <SectionHead id="chains" title="Follow a pick through its trades">
        A pick {club} got in one trade often went straight into the next. {naming} {club} at the end
        {named.some(({ player }) => !player) ? ', or by its years when there is none' : ''}.
      </SectionHead>
      {named.length > 1 ? (
        <div
          role="group"
          aria-label="Chain"
          className="mt-5 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
        >
          {named.map(({ name }, at) => (
            <button
              key={name}
              type="button"
              aria-pressed={at === picked}
              onClick={() => {
                setPicked(at);
                jump(0);
              }}
              className={`${chipStyles({ picked: at === picked, tone: 'ink', onGround: true })} justify-center max-sm:px-3`}
            >
              {name}
            </button>
          ))}
        </div>
      ) : null}
      <ChainTrack chain={chain} steps={steps} step={step} onStep={jump} />
      <div className="mt-6 grid gap-x-12 gap-y-6 border-t border-border pt-6 lg:grid-cols-[17rem_minmax(0,1fr)]">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-4 lg:flex-col lg:items-start lg:justify-start">
          <div>
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {done
                ? `Where it ended, after ${last} trades`
                : `Running total after trade ${step + 1} of ${last}`}
              <span className="sr-only">, {formatSigned(total)} PAV</span>
            </p>
            <p
              aria-hidden="true"
              className="mt-1 font-display text-6xl leading-none font-black tracking-[-0.055em] tabular-nums lg:text-7xl"
            >
              {formatSigned(shown)}
              {starred ? '*' : ''}
            </p>
            <p className="mt-2 text-sm text-muted-foreground">
              {reached.some(({ projected }) => projected) ? 'Projected net PAV' : 'Net PAV'} to{' '}
              {club}
            </p>
          </div>
          <div className="flex w-full gap-2">
            <button
              type="button"
              onClick={play}
              className={`${buttonStyles({ variant: 'primary' })} min-w-24`}
            >
              {playing ? 'Pause' : done ? 'Replay' : 'Play'}
            </button>
            <button
              type="button"
              onClick={() => jump(step - 1)}
              disabled={step === 0}
              className={buttonStyles()}
            >
              Back
            </button>
            <button
              type="button"
              onClick={() => jump(step + 1)}
              disabled={done}
              className={buttonStyles()}
            >
              Next
            </button>
          </div>
        </div>
        <ChainSteps key={chain.name} club={club} chain={chain} steps={steps} step={step} />
      </div>
    </>
  );
}
