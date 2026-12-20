import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import LegalLinks from '@/components/LegalLinks';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { CategoryMatchupSpecimen } from '@/components/fantasyHome/CategoryMatchupSpecimen';
import { StatlyProductSwitcher } from '@/components/navigation/StatlyProductSwitcher';
import {
  STATLY_PUBLIC_ORIGIN,
  STATLY_TIPPING_ORIGIN,
} from '@/components/navigation/statlyProducts';
import { badgeStyles, buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { FANTASY_CATEGORIES, REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

const WORKFLOW_STEPS = [
  {
    number: '01',
    title: 'Draft with your league',
    body: 'Run a live snake or auction draft with pick queues, auto-pick protection, and instant reconnect if a phone drops out.',
  },
  {
    number: '02',
    title: 'Set your weekly 22',
    body: 'Lock your on-field lineup before bounce, track emergencies, and work the waiver wire between rounds.',
  },
  {
    number: '03',
    title: 'Win the categories',
    body: 'Face one rival each round across real Footywire stats. Build a balanced list or punt a category to dominate the rest.',
  },
] as const;

const FEATURE_CARDS = [
  {
    tag: 'Draft room',
    title: 'Built for draft night',
    body: 'Every pick is saved server-side as it lands. Refresh, switch devices, or pause the clock without losing the board.',
  },
  {
    tag: 'Real stats',
    title: 'Nine default categories, or pick your own',
    body: 'Start with goals, tackles, inside 50s, intercepts, contested marks, rebound 50s, contested possessions, effective disposals, and score involvements — or pick your own mix.',
  },
  {
    tag: 'Commissioner',
    title: 'Run the league without spreadsheets',
    body: 'Rotate invite codes, review trades, set waiver budgets, adjust rosters, and publish fixtures from one commissioner desk.',
  },
] as const;

export function FantasyHomePage({ homeHref = '/' }: { readonly homeHref?: string } = {}) {
  return (
    <div data-product="fantasy" className="flex min-h-dvh flex-col bg-muted text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-cut focus:border-2 focus:border-foreground focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-brand-bar-foreground focus-visible:outline-offset-4"
      >
        Skip to content
      </a>

      <header className="ground-red sticky top-0 z-40 border-b border-border">
        <nav
          aria-label="Primary"
          className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2 sm:h-16 sm:px-6 sm:py-0 lg:px-10"
        >
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href={homeHref}
              aria-label="Statly Fantasy home"
              className={`inline-flex min-h-11 shrink-0 items-center ${focusOutline}`}
            >
              <StatlyWordmark className="mr-4 py-3" />
            </Link>
            <span aria-hidden="true" className="hidden h-6 w-px bg-border sm:block" />
            <StatlyProductSwitcher current="fantasy" currentHref={homeHref} />
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/leagues/join"
              className={cn(
                buttonStyles({ variant: 'ghost', size: 'sm' }),
                'hidden min-h-11 sm:inline-flex'
              )}
            >
              Join with code
            </Link>
            <Link
              href="/login?next=%2Fdashboard"
              className={buttonStyles({ variant: 'outline', size: 'sm' })}
            >
              Sign in
            </Link>
          </div>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        {/* Red Fantasy masthead with the MCG line drawing */}
        <section
          aria-labelledby="fantasy-hero-heading"
          data-illustration
          className="ground-red relative overflow-hidden"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
          <img
            src="/brand/masthead-mcg-red.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-bottom sm:block"
          />
          <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-6 sm:pb-16 sm:pt-10 lg:px-10 lg:pb-20">
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
              <img
                src="/brand/masthead-mcg-red.svg"
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute -top-8 bottom-0 -left-4 -right-4 h-[calc(100%+2rem)] w-[calc(100%+2rem)] max-w-none object-cover object-right-bottom sm:hidden"
              />
              <p className="relative m-0 justify-self-start pt-[0.3em]">
                <StatlyWordmark size="mast" className="mb-[0.12em] -ml-[0.034em]" />
              </p>
            </div>

            <div className="mt-4 max-w-2xl space-y-4">
              <h1
                id="fantasy-hero-heading"
                className="text-balance font-display text-[clamp(2rem,5vw,3.5rem)] font-black leading-[0.95] tracking-[-0.04em]"
              >
                afl fantasy, won by categories.
              </h1>
              <p className="max-w-[54ch] font-sans text-base leading-relaxed sm:text-lg">
                Draft your AFL squad, set your weekly lineup, and go head to head across nine real
                Footywire stat categories — built for leagues that want strategy beyond raw
                disposals.
              </p>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/register?next=%2Fleagues%2Fnew"
                className={buttonStyles({ variant: 'primary', size: 'lg' })}
              >
                Create a league
                <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <Link
                href="/leagues/join"
                className={buttonStyles({ variant: 'outline', size: 'lg' })}
              >
                Join with invite code
              </Link>
              <Link
                href="/login?next=%2Fdashboard"
                className={buttonStyles({ variant: 'ghost', size: 'lg' })}
              >
                Sign in to your leagues
              </Link>
            </div>
          </div>
        </section>

        {/* How it works + interactive 9-category scoreboard specimen */}
        <section
          aria-labelledby="how-it-works-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
        >
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-12">
            <div className="space-y-6">
              <div>
                <p className="font-hand text-2xl font-bold text-primary">
                  Every stat line tells a story
                </p>
                <h2
                  id="how-it-works-heading"
                  className="mt-1 text-balance font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl"
                >
                  Category head-to-head, round by round
                </h2>
                <p className="mt-3 font-sans text-base leading-relaxed text-muted-foreground">
                  Instead of chasing one inflated fantasy total, every matchup compares your side
                  against one opponent across nine AFL categories. Record every category on the
                  ladder or award one win to the team taking the most categories.
                </p>
              </div>

              <ol className="space-y-4">
                {WORKFLOW_STEPS.map((step) => (
                  <li
                    key={step.number}
                    className="ground-white flex gap-4 border border-border bg-card p-4"
                  >
                    <span className="font-display text-xl font-black leading-none text-primary tabular-nums">
                      {step.number}
                    </span>
                    <div>
                      <h3 className="font-display text-base font-extrabold text-foreground">
                        {step.title}
                      </h3>
                      <p className="mt-1 font-sans text-sm leading-relaxed text-muted-foreground">
                        {step.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="ground-white border border-border bg-card p-4">
                <p className="font-display text-[0.6875rem] font-extrabold uppercase tracking-[0.1em] text-muted-foreground">
                  Default nine-category preset
                </p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {REAL_DATA_NINE_CATEGORY_PRESET.map((key) => (
                    <li
                      key={key}
                      className="border border-border bg-muted px-2.5 py-1 font-sans text-xs font-semibold text-foreground"
                    >
                      {FANTASY_CATEGORIES[key].label}
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div>
              <CategoryMatchupSpecimen />
            </div>
          </div>
        </section>

        {/* Three-beat feature band on white ground */}
        <section
          aria-labelledby="league-features-heading"
          className="ground-white border-y border-border bg-background"
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
            <div className="max-w-2xl">
              <h2
                id="league-features-heading"
                className="font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl"
              >
                Everything your league needs from draft night to finals
              </h2>
              <p className="mt-2 font-sans text-base leading-relaxed text-muted-foreground">
                Designed for fast decisions on match day — square scoreboards, clear deadlines in
                your league&apos;s timezone, and zero clutter.
              </p>
            </div>

            <div className="mt-8 grid gap-6 md:grid-cols-3">
              {FEATURE_CARDS.map((card) => (
                <article
                  key={card.title}
                  className="flex flex-col justify-between border border-border bg-card p-5 sm:p-6"
                >
                  <div>
                    <span className={badgeStyles({ tone: 'brand', size: 'sm' })}>{card.tag}</span>
                    <h3 className="mt-4 font-display text-xl font-extrabold text-foreground">
                      {card.title}
                    </h3>
                    <p className="mt-2 font-sans text-sm leading-relaxed text-muted-foreground">
                      {card.body}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Closing CTA card on stone sheet (cobalt primary button keeps one sun moment per screen) */}
        <section
          aria-labelledby="get-started-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
        >
          <div className="ground-white border border-border bg-card p-6 sm:p-8 lg:flex lg:items-center lg:justify-between lg:gap-8">
            <div className="max-w-2xl">
              <h2
                id="get-started-heading"
                className="font-display text-2xl font-black tracking-[-0.03em] text-foreground sm:text-3xl"
              >
                Ready for round one
              </h2>
              <p className="mt-2 font-sans text-base leading-relaxed text-muted-foreground">
                Start a new league in under two minutes, or enter an invite code from your
                commissioner.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-3 lg:mt-0 lg:shrink-0">
              <Link
                href="/register?next=%2Fleagues%2Fnew"
                className={buttonStyles({ variant: 'primary', size: 'lg' })}
              >
                Create account
                <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <Link
                href="/login?next=%2Fdashboard"
                className={buttonStyles({ variant: 'outline', size: 'lg' })}
              >
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="ground-red pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-6xl px-4 py-10 text-sm sm:px-6 lg:px-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-2">
              <p className="m-0">
                <Link
                  href={homeHref}
                  aria-label="Statly Fantasy home"
                  className={`inline-flex min-h-11 items-center rounded-cut ${focusOutline}`}
                >
                  <StatlyWordmark />
                </Link>
              </p>
              <p className="m-0 max-w-[42ch] font-sans leading-relaxed text-muted-foreground">
                Category head-to-head AFL fantasy leagues, live drafts, and weekly scoreboards.
              </p>
            </div>

            <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link
                href="/login?next=%2Fdashboard"
                className={`inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline ${focusOutline}`}
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className={`inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline ${focusOutline}`}
              >
                Create account
              </Link>
              <Link
                href="/leagues/join"
                className={`inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline ${focusOutline}`}
              >
                Join league
              </Link>
              <Link
                href={STATLY_PUBLIC_ORIGIN}
                className={`inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline ${focusOutline}`}
              >
                Statly home
              </Link>
              <Link
                href={`${STATLY_PUBLIC_ORIGIN}/afl`}
                className={`inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline ${focusOutline}`}
              >
                AFL Trades
              </Link>
              <Link
                href={STATLY_TIPPING_ORIGIN}
                className={`inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline ${focusOutline}`}
              >
                Statly Tipping
              </Link>
            </nav>
          </div>

          <div className="mt-8 border-t border-border pt-6">
            <LegalLinks prefix="By using Statly, you agree to our" />
          </div>
        </div>
      </footer>
    </div>
  );
}
