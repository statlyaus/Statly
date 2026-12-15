import type { ReactNode } from 'react';
import Link from 'next/link';

import LegalLinks from '@/components/LegalLinks';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { badgeStyles, focusOutline } from '@/components/ui/controlStyles';

const ENTRY_PILLARS = [
  {
    label: 'Category head-to-head',
    detail: 'Nine real Footywire stat categories compared each round.',
  },
  {
    label: 'Persisted draft rooms',
    detail: 'Snake and auction picks saved server-side as they land.',
  },
  {
    label: 'Commissioner desk',
    detail: 'Waivers, trades, lineups, and invite codes in one place.',
  },
] as const;

interface AuthEntryShellProps {
  readonly badgeLabel: string;
  readonly heading: string;
  readonly description: string;
  readonly mobileMark: ReactNode;
  readonly legalPrefix: string;
  readonly footerActions?: ReactNode;
  readonly children: ReactNode;
}

export function AuthEntryShell({
  badgeLabel,
  heading,
  description,
  mobileMark,
  legalPrefix,
  footerActions,
  children,
}: AuthEntryShellProps) {
  return (
    <div className="grid min-h-dvh bg-muted text-foreground lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
      {/* Desktop brand panel: cobalt ground with MCG line drawing */}
      <aside
        aria-label="About Statly Fantasy"
        data-illustration
        className="ground-cobalt relative hidden flex-col justify-between overflow-hidden px-10 py-10 lg:flex xl:px-14 xl:py-12"
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
        <img
          src="/brand/masthead-mcg.svg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-bottom"
        />

        <div className="relative flex items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="Statly home"
            className={`inline-flex min-h-11 items-center rounded-cut ${focusOutline}`}
          >
            <StatlyWordmark />
          </Link>
          <span className={badgeStyles({ tone: 'neutral', size: 'sm' })}>{badgeLabel}</span>
        </div>

        <div className="relative my-auto py-12">
          <p className="max-w-[14ch] font-display text-[clamp(2.5rem,4vw,3.75rem)] font-black leading-[0.92] tracking-[-0.045em]">
            afl fantasy, won by categories.
          </p>
          <p className="mt-5 max-w-[44ch] font-sans text-base leading-relaxed text-muted-foreground">
            Draft your squad, set your weekly lineup, and compete across nine real AFL stat
            categories with your league.
          </p>

          <ul className="mt-8 space-y-4 border-t border-border pt-6">
            {ENTRY_PILLARS.map((pillar) => (
              <li key={pillar.label} className="grid gap-0.5">
                <span className="font-display text-sm font-extrabold">{pillar.label}</span>
                <span className="font-sans text-sm text-muted-foreground">{pillar.detail}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative m-0 font-sans text-xs text-muted-foreground">
          Category head-to-head AFL fantasy leagues.
        </p>
      </aside>

      {/* Form column: stone page sheet with crisp square white card */}
      <main
        id="main-content"
        tabIndex={-1}
        className="flex min-h-dvh flex-col justify-center bg-muted px-4 py-8 outline-none sm:px-6 lg:px-12 lg:py-12"
      >
        <div className="mx-auto w-full max-w-lg">
          <div className="mb-6 text-center lg:hidden">{mobileMark}</div>

          <section className="ground-white border border-border bg-card p-6 sm:p-8">
            <header className="mb-6 border-b border-border pb-5">
              <p className="mb-2 font-display text-[0.6875rem] font-extrabold uppercase tracking-[0.1em] text-muted-foreground lg:hidden">
                {badgeLabel}
              </p>
              <h1 className="font-display text-2xl font-black tracking-[-0.03em] text-foreground sm:text-3xl">
                {heading}
              </h1>
              <p className="mt-2 font-sans text-sm leading-6 text-muted-foreground">
                {description}
              </p>
            </header>

            {children}

            {footerActions ? (
              <div className="mt-8 border-t border-border pt-6">{footerActions}</div>
            ) : null}
          </section>

          <LegalLinks prefix={legalPrefix} className="mt-6 text-center" />
        </div>
      </main>
    </div>
  );
}
