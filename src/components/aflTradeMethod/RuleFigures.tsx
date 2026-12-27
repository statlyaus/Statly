import type { ReactNode } from 'react';

import { JumperImage } from '@/components/ui/PremadeImage';
import { cn } from '@/lib/utils';

import { DAWSON_TRADE } from './dawsonExample';
import { f1 } from './explainerFormat';

/*
 * One small drawing for each rule on the method page, in white on cobalt. Each only repeats the rule
 * written under it, so all of them are hidden from screen readers.
 */

const huge = 'font-display text-5xl leading-none font-black tracking-[-0.05em] tabular-nums';
const dashed = 'border-2 border-dashed border-foreground/60';

function Jumper({ club }: { club: string }) {
  return (
    <span className="grid justify-items-center gap-1 text-sm leading-tight font-semibold">
      <JumperImage
        src={`/brand/jumpers/${club.toLowerCase()}.webp`}
        sizes="64px"
        data-illustration=""
        className="block h-20 w-auto"
      />
      {club}
    </span>
  );
}

function Arrow({ later = false }: { later?: boolean }) {
  return (
    <svg viewBox="0 0 48 24" className="w-12 shrink-0 fill-none stroke-foreground stroke-3">
      <path d="M2 12h40" strokeDasharray={later ? '6 6' : undefined} />
      <path d="M33 3l10 9-10 9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div aria-hidden="true" className="flex h-28 items-center gap-4">
      {children}
    </div>
  );
}

/** His time at the club that traded for him is solid. Before and after it are outlines. */
export function FirstStint() {
  return (
    <Frame>
      <div className="grid h-16 w-full grid-cols-[1fr_2fr_1fr] text-sm font-semibold">
        <span className={cn('grid place-items-center border-r-0', dashed)}>Before</span>
        <span className="grid place-items-center bg-foreground font-display text-lg font-extrabold text-background">
          Counts
        </span>
        <span className={cn('grid place-items-center border-l-0', dashed)}>After</span>
      </div>
    </Frame>
  );
}

export function PickBecomesPlayer() {
  const { selection, club } = DAWSON_TRADE.pickOutcome;
  return (
    <Frame>
      <span className="grid h-24 w-20 place-items-center border-2 border-foreground py-2 text-center">
        <span className="text-sm font-semibold">Pick</span>
        <b className={huge}>{selection}</b>
      </span>
      <Arrow />
      <Jumper club={club} />
    </Frame>
  );
}

export function BidShare() {
  return (
    <Frame>
      <div className="grid h-16 w-full grid-cols-[6fr_4fr]">
        <span className="flex items-center bg-foreground px-3 font-display text-3xl font-black tracking-[-0.04em] text-background">
          60%
        </span>
        <span className={cn('border-l-0', dashed)} />
      </div>
    </Frame>
  );
}

export function TradedOn() {
  return (
    <Frame>
      <Jumper club="Adelaide" />
      <Arrow />
      <Jumper club="Sydney" />
      <Arrow later />
    </Frame>
  );
}

export function AddsToZero() {
  const net = f1(DAWSON_TRADE.adelaideNet2026);
  return (
    <Frame>
      <span className={huge}>+{net}</span>
      <i className="h-20 border-l-2 border-foreground" />
      <span className={huge}>−{net}</span>
    </Frame>
  );
}

export function NotInYet() {
  return (
    <Frame>
      <span className="h-20 font-display text-[9rem] leading-none font-black">*</span>
    </Frame>
  );
}
