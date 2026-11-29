'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { buttonStyles, tableStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

// PROTOTYPE (ticket 14b). Three structurally different empty states, each with its own Sherrin
// motion. Every motion stops under prefers-reduced-motion. Not for main.

type Variant = 'A' | 'B' | 'C';
const VARIANTS: Variant[] = ['A', 'B', 'C'];
const NAMES: Record<Variant, string> = {
  A: 'Roll in, then rock',
  B: 'Bounce on a shadow',
  C: 'Pencil boil + hand note',
};

const KEYFRAMES = `
@keyframes sherrin-roll-in {
  0% { transform: translateX(-140px) rotate(-320deg); opacity: 0; }
  70% { transform: translateX(6px) rotate(8deg); opacity: 1; }
  100% { transform: translateX(0) rotate(0deg); opacity: 1; }
}
@keyframes sherrin-rock {
  0%, 100% { transform: rotate(-6deg); }
  50% { transform: rotate(6deg); }
}
@keyframes sherrin-bounce {
  0%, 100% { transform: translateY(0) scale(1.08, 0.9); }
  12% { transform: translateY(-4px) scale(0.96, 1.05); }
  50% { transform: translateY(-34px) rotate(-14deg) scale(1, 1); }
  88% { transform: translateY(-4px) scale(0.96, 1.05); }
}
@keyframes sherrin-shadow {
  0%, 100% { transform: scaleX(1); opacity: 0.35; }
  50% { transform: scaleX(0.55); opacity: 0.15; }
}
@keyframes sherrin-tilt {
  0%, 100% { transform: rotate(-14deg); }
  50% { transform: rotate(-8deg); }
}
.sherrin-roll { animation: sherrin-roll-in 900ms cubic-bezier(.2,.8,.3,1) both, sherrin-rock 2.6s ease-in-out 900ms infinite; transform-origin: 50% 85%; }
.sherrin-bounce { animation: sherrin-bounce 1.4s cubic-bezier(.45,0,.55,1) infinite; transform-origin: 50% 100%; }
.sherrin-shadow { animation: sherrin-shadow 1.4s cubic-bezier(.45,0,.55,1) infinite; }
.sherrin-tilt { animation: sherrin-tilt 3.2s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) {
  .sherrin-roll, .sherrin-bounce, .sherrin-shadow, .sherrin-tilt { animation: none; }
}
`;

/** The SherrinMark drawing (src/components/brand/StatlyWordmark.tsx); `boil` re-seeds the pencil wobble. */
function Ball({ className, boil = false, id }: { className?: string; boil?: boolean; id: string }) {
  return (
    <svg viewBox="0 0 120 80" aria-hidden="true" focusable="false" className={className}>
      <defs>
        <filter id={id}>
          <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="4">
            {boil ? (
              <animate
                attributeName="seed"
                values="4;9;15;22"
                dur="0.5s"
                calcMode="discrete"
                repeatCount="indefinite"
              />
            ) : null}
          </feTurbulence>
          <feDisplacementMap in="SourceGraphic" scale="3.2" />
        </filter>
      </defs>
      <g
        filter={`url(#${id})`}
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path
          fill="var(--background)"
          stroke="none"
          d="M10 42 C 22 14, 92 6, 110 36 C 98 66, 30 72, 10 42 Z"
        />
        <path strokeWidth="3" d="M10 42 C 22 14, 92 6, 110 36 C 98 66, 30 72, 10 42 Z" />
        <path strokeWidth="2" d="M48 24 L 74 22 M52 19 l2 9 M58 18 l1 9 M64 18 l1 9 M70 18 l0 8" />
        <path strokeWidth="2" d="M24 46 C 46 52, 76 50, 98 40" />
        <circle cx="46" cy="38" r="2.6" fill="currentColor" stroke="none" />
        <circle cx="58" cy="37" r="2.6" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}

function Label({ children }: { children: ReactNode }) {
  return (
    <span className="font-display text-[11px] font-bold uppercase tracking-[0.1em] text-primary">
      {children}
    </span>
  );
}

/** The ordinary case: a filtered table with no rows. */
function PlayersFrame({ children }: { children: ReactNode }) {
  return (
    <div className={tableStyles.frame}>
      <table className={tableStyles.table}>
        <thead>
          <tr className={tableStyles.headRow}>
            <th className={tableStyles.th}>Player</th>
            <th className={cn(tableStyles.th, tableStyles.number)}>Goals</th>
            <th className={cn(tableStyles.th, tableStyles.number)}>Tackles</th>
          </tr>
        </thead>
      </table>
      {children}
    </div>
  );
}

function VariantA() {
  return (
    <>
      <PlayersFrame>
        <div className="flex flex-col items-center gap-3 px-6 py-12 text-center">
          <Ball id="a1" className="sherrin-roll w-28 text-foreground" />
          <p className="text-base">No players match those filters.</p>
          <button type="button" className={buttonStyles()}>
            Clear filters
          </button>
        </div>
      </PlayersFrame>
      <section className="flex flex-col items-center gap-3 border-2 border-dashed border-border px-6 py-12 text-center">
        <Ball id="a2" className="sherrin-roll w-28 text-foreground" />
        <Label>Coming soon</Label>
        <h2 className="font-display text-2xl font-extrabold">Head-to-head history</h2>
        <p className="max-w-sm text-base text-muted-foreground">
          Every result between two teams in your league will show here.
        </p>
        <a href="#" className={textLinkStyles}>
          Back to standings
        </a>
      </section>
    </>
  );
}

function VariantB() {
  const ball = (id: string) => (
    <div className="relative flex size-32 flex-none items-end justify-center bg-muted pb-4">
      <span className="sherrin-shadow absolute bottom-3 h-2 w-16 rounded-[50%] bg-foreground" />
      <Ball id={id} className="sherrin-bounce relative w-20 text-foreground" />
    </div>
  );
  return (
    <>
      <PlayersFrame>
        <div className="flex items-center gap-6 px-6 py-6">
          {ball('b1')}
          <div className="flex flex-col items-start gap-3">
            <p className="text-base">No players match those filters.</p>
            <button type="button" className={buttonStyles()}>
              Clear filters
            </button>
          </div>
        </div>
      </PlayersFrame>
      <section className="flex items-center gap-6 border border-border bg-card px-6 py-6">
        {ball('b2')}
        <div className="flex flex-col items-start gap-2">
          <Label>Coming soon</Label>
          <h2 className="font-display text-2xl font-extrabold">Head-to-head history</h2>
          <p className="max-w-sm text-base text-muted-foreground">
            Every result between two teams in your league will show here.
          </p>
          <a href="#" className={textLinkStyles}>
            Back to standings
          </a>
        </div>
      </section>
    </>
  );
}

function VariantC() {
  return (
    <>
      <PlayersFrame>
        <div className="flex flex-col items-start gap-3 px-6 py-10">
          <Ball id="c1" boil className="sherrin-tilt w-24 text-foreground" />
          <p className="text-base">No players match those filters.</p>
          <button type="button" className={buttonStyles()}>
            Clear filters
          </button>
        </div>
      </PlayersFrame>
      <section className="grid gap-4 border border-border bg-card px-6 py-10 sm:grid-cols-[auto_1fr] sm:items-center">
        <div className="relative w-32">
          <Ball id="c2" boil className="sherrin-tilt w-32 text-foreground" />
          <span className="absolute -right-24 -top-4 rotate-[-6deg] font-hand text-[26px] font-bold text-primary">
            coming soon!
          </span>
        </div>
        <div className="flex flex-col items-start gap-2 sm:pl-24">
          <h2 className="font-display text-2xl font-extrabold">Head-to-head history</h2>
          <p className="max-w-sm text-base text-muted-foreground">
            Every result between two teams in your league will show here.
          </p>
          <a href="#" className={textLinkStyles}>
            Back to standings
          </a>
        </div>
      </section>
    </>
  );
}

function Switcher({ current }: { current: Variant }) {
  const router = useRouter();
  const go = (step: number) => {
    const next = VARIANTS[(VARIANTS.indexOf(current) + step + VARIANTS.length) % VARIANTS.length];
    router.replace(`?variant=${next}`, { scroll: false });
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, [contenteditable]')) return;
      if (event.key === 'ArrowLeft') go(-1);
      if (event.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (process.env.NODE_ENV === 'production') return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 bg-foreground px-4 py-2 text-sm text-background shadow-lg">
      <button type="button" onClick={() => go(-1)} aria-label="Previous variant">
        ←
      </button>
      <span>
        {current} ({NAMES[current]})
      </span>
      <button type="button" onClick={() => go(1)} aria-label="Next variant">
        →
      </button>
    </div>
  );
}

export function EmptyStatePrototype({ variant }: { variant: Variant }) {
  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-8 px-4 py-10">
      <style>{KEYFRAMES}</style>
      <header className="flex flex-col gap-1">
        <Label>Prototype · ticket 14b</Label>
        <h1 className="font-display text-3xl font-black">Empty states with the Sherrin</h1>
        <p className="text-muted-foreground">
          Top: an ordinary empty list. Bottom: a feature that is not built yet.
        </p>
      </header>
      {variant === 'A' && <VariantA key="A" />}
      {variant === 'B' && <VariantB key="B" />}
      {variant === 'C' && <VariantC key="C" />}
      <Switcher current={variant} />
    </main>
  );
}
