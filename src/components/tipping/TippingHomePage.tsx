import type { ReactElement } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import LegalLinks from '@/components/LegalLinks';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { StatlyProductSwitcher } from '@/components/navigation/StatlyProductSwitcher';
import {
  STATLY_FANTASY_ORIGIN,
  STATLY_PUBLIC_ORIGIN,
} from '@/components/navigation/statlyProducts';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { badgeStyles, buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { PublicTippingPreview } from '@/server/tipping/readModels';

import { formatBounce, roundLabel } from './tippingFormat';

const HUB_LOGIN_HREF = '/login?next=%2Ftipping%2Fhub';
const PLAY_LOGIN_HREF = '/login?next=%2Ftipping%2Fplay';
const COMPS_LOGIN_HREF = '/login?next=%2Ftipping%2Fcomps';
const REGISTER_HREF = '/register?next=%2Ftipping%2Fhub';

const RULES = [
  {
    title: 'Tip every match',
    body: 'Pick the winner of each game in the round. Each tip is worth one point, and a draw gives everyone with a tip the point.',
  },
  {
    title: 'Change your mind until the bounce',
    body: 'Each match locks at its own start time, so a Thursday night game never stops you tipping Sunday.',
  },
  {
    title: 'Margin breaks ties',
    body: 'Guess the winning margin of the round’s first match. The tipster closest across the season wins a tie on points.',
  },
  {
    title: 'One set of tips, every comp',
    body: 'Tip once and it counts in your work comp, the family comp and the pub comp at the same time.',
  },
] as const;

const FEATURE_CARDS = [
  {
    tag: 'Tip sheet',
    title: 'Locks match by match',
    body: 'Every match locks at its scheduled bounce. Picks and tip splits stay hidden until lock so nobody can copy the office expert.',
  },
  {
    tag: 'Private comps',
    title: 'Invite with one code or link',
    body: 'Share an eight-character invite code or link. Choose away, home or no-tip missed-tip rules and optional perfect-round bonuses.',
  },
  {
    tag: 'Scoring',
    title: 'Official results, automatic re-scores',
    body: 'Ladders derive directly from official AFL results with margin tie-breaks, current streaks and each round’s top tipster.',
  },
] as const;

const SAMPLE = [
  { home: 'Carlton', away: 'Richmond', homePct: 71 },
  { home: 'Geelong', away: 'Hawthorn', homePct: 48 },
  { home: 'Sydney', away: 'Collingwood', homePct: 56 },
] as const;

const footerLink = `inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline ${focusOutline}`;

export function TippingHomePage({
  homeHref = '/',
  preview = null,
}: {
  readonly homeHref?: string;
  readonly preview?: PublicTippingPreview | null;
} = {}): ReactElement {
  return (
    <div data-product="tipping" className="flex min-h-dvh flex-col bg-muted text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-cut focus:border-2 focus:border-foreground focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-brand-bar-foreground focus-visible:outline-offset-4"
      >
        Skip to content
      </a>

      <header className="ground-sun sticky top-0 z-40 border-b border-border">
        <nav
          aria-label="Primary"
          className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2 sm:h-16 sm:px-6 sm:py-0 lg:px-10"
        >
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href={homeHref}
              aria-label="Statly Tipping home"
              className={`inline-flex min-h-11 shrink-0 items-center ${focusOutline}`}
            >
              <StatlyWordmark className="py-3" />
            </Link>
            <span aria-hidden="true" className="hidden h-6 w-px bg-border sm:block" />
            <StatlyProductSwitcher current="tipping" currentHref={homeHref} />
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              href={COMPS_LOGIN_HREF}
              className={cn(
                buttonStyles({ variant: 'ghost', size: 'sm' }),
                'hidden min-h-11 sm:inline-flex'
              )}
            >
              Join with code
            </Link>
            <Link
              href={HUB_LOGIN_HREF}
              className={buttonStyles({ variant: 'outline', size: 'sm' })}
            >
              Sign in
            </Link>
          </div>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <section
          aria-labelledby="tipping-hero-heading"
          data-illustration
          className="ground-sun relative overflow-hidden"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
          <img
            src="/brand/masthead-mcg-sun.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-bottom sm:block"
          />
          <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-6 sm:pb-16 sm:pt-10 lg:px-10 lg:pb-20">
            <div className="relative">
              {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
              <img
                src="/brand/masthead-mcg-sun.svg"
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
                id="tipping-hero-heading"
                className="text-balance font-display text-[clamp(2rem,5vw,3.5rem)] font-black leading-[0.95] tracking-[-0.04em]"
              >
                footy tipping with your mates.
              </h1>
              <p className="max-w-[54ch] font-sans text-base leading-relaxed sm:text-lg">
                Tip the winner of every AFL match, start a comp for your office or family, and see
                who tipped what once each game bounces.
              </p>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href={REGISTER_HREF}
                className={buttonStyles({ variant: 'primary', size: 'lg' })}
              >
                Start tipping
                <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <Link
                href={COMPS_LOGIN_HREF}
                className={buttonStyles({ variant: 'outline', size: 'lg' })}
              >
                Join a comp with a code
              </Link>
              <Link
                href={HUB_LOGIN_HREF}
                className={buttonStyles({ variant: 'ghost', size: 'lg' })}
              >
                Sign in to your comps
              </Link>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="tipping-rules-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
        >
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-12">
            <div className="space-y-6">
              <div>
                <p className="font-hand text-2xl font-bold text-primary">
                  One tip sheet, every comp
                </p>
                <h2
                  id="tipping-rules-heading"
                  className="mt-1 text-balance font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl"
                >
                  How tipping works
                </h2>
              </div>
              <ol className="space-y-4">
                {RULES.map((rule, index) => (
                  <li
                    key={rule.title}
                    className="ground-white flex gap-4 border border-border bg-card p-4"
                  >
                    <span className="font-display text-xl font-black leading-none text-primary tabular-nums">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <div>
                      <h3 className="font-display text-base font-extrabold text-foreground">
                        {rule.title}
                      </h3>
                      <p className="mt-1 font-sans text-sm leading-relaxed text-muted-foreground">
                        {rule.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="space-y-6">
              {preview && preview.matches.length > 0 ? (
                <section
                  aria-labelledby="upcoming-round-heading"
                  className="ground-white border border-border bg-card p-4 sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2
                      id="upcoming-round-heading"
                      className="font-display text-xl font-extrabold text-foreground"
                    >
                      {preview.season} · {roundLabel(preview.round)}
                    </h2>
                    <span className={badgeStyles({ tone: 'brand', size: 'sm' })}>
                      {preview.nextLockAt ? 'Open for tips' : 'Round underway'}
                    </span>
                  </div>
                  {preview.nextLockAt ? (
                    <p className="mt-1.5 font-sans text-xs text-muted-foreground">
                      Next lock: {formatBounce(preview.nextLockAt)}
                    </p>
                  ) : null}
                  <ul className="mt-4 divide-y divide-border">
                    {preview.matches.slice(0, 6).map((match) => (
                      <li
                        key={match.matchUid}
                        className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                      >
                        <div className="flex flex-wrap items-center gap-2 font-display text-sm font-bold">
                          <ClubSquare club={match.homeTeam} />
                          <span className="font-sans text-xs font-normal text-muted-foreground">
                            v
                          </span>
                          <ClubSquare club={match.awayTeam} />
                          {match.isMarginMatch ? (
                            <span className={badgeStyles({ tone: 'muted', size: 'sm' })}>
                              Margin
                            </span>
                          ) : null}
                        </div>
                        <span className="font-sans text-xs text-muted-foreground">
                          {formatBounce(match.startTimeUtc)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-4 border-t border-border pt-4">
                    <Link
                      href={PLAY_LOGIN_HREF}
                      className={buttonStyles({ variant: 'primary', size: 'sm' })}
                    >
                      Sign in to tip {roundLabel(preview.round)}
                      <ArrowRight className="size-4" aria-hidden="true" />
                    </Link>
                  </div>
                </section>
              ) : null}

              <section
                aria-labelledby="tip-split-heading"
                className="ground-white border border-border bg-card p-4 sm:p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2
                    id="tip-split-heading"
                    className="font-display text-xl font-extrabold text-foreground"
                  >
                    Who the comp tipped
                  </h2>
                  <span className={badgeStyles({ tone: 'muted' })}>Sample round</span>
                </div>
                <p className="mt-2 font-sans text-sm leading-relaxed text-muted-foreground">
                  Once a match bounces, everyone sees how the tips split. Before then they stay
                  hidden, so nobody can copy the office expert.
                </p>
                <ul className="mt-4 divide-y divide-border">
                  {SAMPLE.map((match) => (
                    <li key={match.home} className="space-y-2 py-3">
                      <div className="flex items-center justify-between gap-2 font-display text-sm font-bold">
                        <ClubSquare club={match.home} />
                        <span className="font-sans text-xs font-normal text-muted-foreground">
                          v
                        </span>
                        <ClubSquare club={match.away} />
                      </div>
                      <div className="flex h-3 border border-foreground" aria-hidden="true">
                        <span className="bg-primary" style={{ width: `${match.homePct}%` }} />
                        <span className="flex-1 bg-foreground" />
                      </div>
                      <p className="flex justify-between font-sans text-xs tabular-nums text-foreground">
                        <span>
                          {match.homePct}% {match.home}
                        </span>
                        <span>
                          {100 - match.homePct}% {match.away}
                        </span>
                      </p>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="tipping-features-heading"
          className="ground-white border-y border-border bg-background"
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
            <div className="max-w-2xl">
              <h2
                id="tipping-features-heading"
                className="font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl"
              >
                Built for office comps, family ladders and group chats
              </h2>
              <p className="mt-2 font-sans text-base leading-relaxed text-muted-foreground">
                No ads, no spreadsheets, and one set of picks that follows you across every private
                comp you join.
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

        <section
          aria-labelledby="tipping-start-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
        >
          <div className="ground-white border border-border bg-card p-6 sm:p-8 lg:flex lg:items-center lg:justify-between lg:gap-8">
            <div className="max-w-2xl">
              <h2
                id="tipping-start-heading"
                className="font-display text-2xl font-black tracking-[-0.03em] text-foreground sm:text-3xl"
              >
                Ready for the next bounce
              </h2>
              <p className="mt-2 font-sans text-base leading-relaxed text-muted-foreground">
                Start a private comp in under a minute, or enter an invite code from your organiser.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-3 lg:mt-0 lg:shrink-0">
              <Link
                href={REGISTER_HREF}
                className={buttonStyles({ variant: 'primary', size: 'lg' })}
              >
                Create account
                <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <Link
                href={HUB_LOGIN_HREF}
                className={buttonStyles({ variant: 'outline', size: 'lg' })}
              >
                Sign in
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="ground-sun pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-6xl px-4 py-10 text-sm sm:px-6 lg:px-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-2">
              <p className="m-0">
                <Link
                  href={homeHref}
                  aria-label="Statly Tipping home"
                  className={`inline-flex min-h-11 items-center rounded-cut ${focusOutline}`}
                >
                  <StatlyWordmark />
                </Link>
              </p>
              <p className="m-0 max-w-[42ch] font-sans leading-relaxed text-muted-foreground">
                Tips are scored from each match’s final result. If a result is corrected, every comp
                re-scores.
              </p>
            </div>
            <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link href={HUB_LOGIN_HREF} className={footerLink}>
                Sign in
              </Link>
              <Link href={REGISTER_HREF} className={footerLink}>
                Create account
              </Link>
              <Link href={STATLY_PUBLIC_ORIGIN} className={footerLink}>
                Statly home
              </Link>
              <Link href={`${STATLY_PUBLIC_ORIGIN}/afl`} className={footerLink}>
                AFL Trades
              </Link>
              <Link href={STATLY_FANTASY_ORIGIN} className={footerLink}>
                Statly Fantasy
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
