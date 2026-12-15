import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import LegalLinks from '@/components/LegalLinks';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { badgeStyles, buttonStyles, focusOutline } from '@/components/ui/controlStyles';

const PLAY_HREF = '/login?next=%2Ftipping%2Fplay';
const COMPS_HREF = '/login?next=%2Ftipping%2Fcomps';

const RULES = [
  {
    title: 'Tip every match',
    body: 'Pick the winner of each game in the round. Each tip is worth one point, and a draw gives everyone the point.',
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

const SAMPLE = [
  { home: 'Carlton', away: 'Richmond', homePct: 71 },
  { home: 'Geelong', away: 'Hawthorn', homePct: 48 },
  { home: 'Sydney', away: 'Collingwood', homePct: 56 },
] as const;

const footerLink = `inline-flex min-h-11 items-center font-semibold underline-offset-4 hover:underline ${focusOutline}`;

/** `homeHref` is where the wordmark goes: Statly's home, so the installed app always has a way back. */
export function TippingHomePage({
  homeHref = '/',
}: { readonly homeHref?: string } = {}): React.JSX.Element {
  return (
    <div className="flex min-h-dvh flex-col bg-muted text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:inline-flex focus:min-h-11 focus:items-center focus:rounded-cut focus:border-2 focus:border-foreground focus:bg-background focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-foreground focus-visible:outline-[3px] focus-visible:outline-dashed focus-visible:outline-brand-bar-foreground focus-visible:outline-offset-4"
      >
        Skip to content
      </a>

      <header className="ground-cobalt sticky top-0 z-40 border-b border-border">
        <nav
          aria-label="Primary"
          className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2 sm:h-16 sm:px-6 sm:py-0 lg:px-10"
        >
          <Link
            href={homeHref}
            aria-label="Statly home"
            className={`inline-flex min-h-11 shrink-0 items-center ${focusOutline}`}
          >
            <StatlyWordmark className="mr-4 py-3" />
          </Link>
          <Link
            href="/login?next=%2Ftipping%2Fplay"
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
          >
            Sign in
          </Link>
        </nav>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <section
          aria-labelledby="tipping-hero-heading"
          data-illustration
          className="ground-cobalt relative overflow-hidden"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
          <img
            src="/brand/masthead-mcg.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-bottom sm:block"
          />
          <div className="relative mx-auto max-w-6xl px-4 pb-12 pt-8 sm:px-6 sm:pb-16 sm:pt-10 lg:px-10 lg:pb-20">
            <p className="relative m-0 pt-[0.3em]">
              <StatlyWordmark size="mast" className="mb-[0.12em] -ml-[0.034em]" />
            </p>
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
              <Link href={PLAY_HREF} className={buttonStyles({ variant: 'primary', size: 'lg' })}>
                Start tipping
                <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <Link href={COMPS_HREF} className={buttonStyles({ variant: 'outline', size: 'lg' })}>
                Join a comp with a code
              </Link>
            </div>
          </div>
        </section>

        <section
          aria-labelledby="tipping-rules-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
        >
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-12">
            <div className="space-y-6">
              <h2
                id="tipping-rules-heading"
                className="text-balance font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl"
              >
                How tipping works
              </h2>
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
                      <span className="font-sans text-xs font-normal text-muted-foreground">v</span>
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
        </section>
      </main>

      <footer className="ground-cobalt pb-[env(safe-area-inset-bottom)]">
        <div className="mx-auto max-w-6xl px-4 py-10 text-sm sm:px-6 lg:px-10">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <p className="m-0 max-w-[42ch] font-sans leading-relaxed text-muted-foreground">
              Tips are scored from each match’s final result. If a result is corrected, every comp
              re-scores.
            </p>
            <nav aria-label="Footer" className="flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link href={PLAY_HREF} className={footerLink}>
                Sign in
              </Link>
              <Link href="/register?next=%2Ftipping%2Fplay" className={footerLink}>
                Create account
              </Link>
              <Link href="/fantasy" className={footerLink}>
                Statly fantasy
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
