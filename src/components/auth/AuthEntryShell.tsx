import type { ReactNode } from 'react';
import Link from 'next/link';

import LegalLinks from '@/components/LegalLinks';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { badgeStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

/** The brand panel's words, colour and drawing for each product a visitor can be signing in to. */
const PANELS = {
  fantasy: {
    name: 'Statly Fantasy',
    groundClass: 'ground-red',
    illustrationSrc: '/brand/masthead-mcg-red.svg',
    headline: 'afl fantasy, won by categories.',
    intro:
      'Draft your squad, set your weekly lineup, and compete across nine real AFL stat categories with your league.',
    pillars: [
      {
        label: 'Won on categories',
        detail: 'Nine stat categories, one opponent each round.',
      },
      {
        label: 'Live drafts',
        detail: 'Each pick is saved the moment it’s made.',
      },
      {
        label: 'Commissioner desk',
        detail: 'Waivers, trades, rosters and invite codes.',
      },
    ],
    footnote: 'Category head-to-head AFL fantasy leagues.',
  },
  tipping: {
    name: 'Statly Tipping',
    groundClass: 'ground-sun',
    illustrationSrc: '/brand/masthead-mcg-sun.svg',
    headline: 'footy tipping with your mates.',
    intro: 'Pick the winner of every AFL match and climb the ladder in each comp you are in.',
    pillars: [
      {
        label: 'Open until the bounce',
        detail: 'Each match locks at its own start time.',
      },
      {
        label: 'One set of tips',
        detail: 'Your tips count in every comp you join.',
      },
      {
        label: 'Official results',
        detail: 'If the AFL corrects a result, every comp re-scores.',
      },
    ],
    footnote: 'AFL tipping comps with your own ladder.',
  },
} as const;

interface AuthEntryShellProps {
  readonly badgeLabel: string;
  readonly product?: keyof typeof PANELS;
  readonly heading: string;
  readonly description: string;
  readonly mobileMark: ReactNode;
  readonly legalPrefix: string;
  readonly footerActions?: ReactNode;
  readonly children: ReactNode;
}

export function AuthEntryShell({
  badgeLabel,
  product = 'fantasy',
  heading,
  description,
  mobileMark,
  legalPrefix,
  footerActions,
  children,
}: AuthEntryShellProps) {
  const panel = PANELS[product];
  return (
    <div
      data-product={product}
      className="grid min-h-dvh bg-muted text-foreground lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
    >
      {/* Desktop brand panel: the product's ground, the words, then the MCG line drawing below them */}
      <aside
        aria-label={`About ${panel.name}`}
        data-illustration
        className={cn(
          panel.groundClass,
          'hidden flex-col overflow-hidden px-10 py-10 lg:flex xl:px-14 xl:py-12'
        )}
      >
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="Statly home"
            className={`inline-flex min-h-11 items-center rounded-cut ${focusOutline}`}
          >
            <StatlyWordmark />
          </Link>
          <span className={badgeStyles({ tone: 'neutral', size: 'sm' })}>{badgeLabel}</span>
        </div>

        <div className="pb-8 pt-10">
          <p className="max-w-[14ch] font-display text-[clamp(2.5rem,4vw,3.75rem)] font-black leading-[0.92] tracking-[-0.045em]">
            {panel.headline}
          </p>
          <p className="mt-5 max-w-[44ch] font-sans text-base leading-relaxed text-muted-foreground">
            {panel.intro}
          </p>

          <ul className="mt-8 space-y-4 border-t border-border pt-6">
            {panel.pillars.map((pillar) => (
              <li key={pillar.label} className="grid gap-0.5">
                <span className="font-display text-sm font-extrabold">{pillar.label}</span>
                <span className="font-sans text-sm text-muted-foreground">{pillar.detail}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="m-0 font-sans text-xs text-muted-foreground">{panel.footnote}</p>

        <div
          aria-hidden="true"
          className="relative -mx-10 -mb-10 min-h-48 flex-1 xl:-mx-14 xl:-mb-12"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
          <img
            src={panel.illustrationSrc}
            alt=""
            className="pointer-events-none absolute inset-0 size-full object-cover object-right-bottom"
          />
        </div>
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
