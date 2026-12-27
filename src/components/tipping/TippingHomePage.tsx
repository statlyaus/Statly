import type { ReactElement } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { BrandMasthead } from '@/components/brand/BrandMasthead';
import {
  FeatureBand,
  NumberedSteps,
  ProductFrontFooter,
  ProductFrontHeader,
  StartCard,
} from '@/components/navigation/ProductFrontPage';
import { SkipToContentLink } from '@/components/navigation/SkipToContentLink';
import { StatlyProductBar } from '@/components/navigation/StatlyProductNav';
import {
  STATLY_FANTASY_ORIGIN,
  STATLY_PUBLIC_ORIGIN,
} from '@/components/navigation/statlyProducts';
import { roundIn, roundName } from '@/components/aflFixture/roundNames';
import { ClubSquare } from '@/components/ui/ClubSquare';
import { badgeStyles, buttonStyles } from '@/components/ui/controlStyles';
import type { PublicTippingPreview } from '@/server/tipping/readModels';

import { formatBounce } from './tippingFormat';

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
    title: 'Shows what’s left to tip',
    body: 'The sheet counts the matches you still need to tip, and the save button stays on screen.',
  },
  {
    tag: 'Private comps',
    title: 'Invite with one code or link',
    body: 'Send an eight-character code or a link. You choose what a missed tip gets (the away team, the home team or nothing) and whether a perfect round earns bonus points.',
  },
  {
    tag: 'Scoring',
    title: 'Ladders from official results',
    body: 'Each ladder shows streaks and the round’s top tipster. If the AFL corrects a result, every comp re-scores.',
  },
] as const;

const SAMPLE = [
  { home: 'Carlton', away: 'Richmond', homePct: 71 },
  { home: 'Geelong', away: 'Hawthorn', homePct: 48 },
  { home: 'Sydney', away: 'Collingwood', homePct: 56 },
] as const;

export function TippingHomePage({
  homeHref = '/',
  preview = null,
}: {
  readonly homeHref?: string;
  readonly preview?: PublicTippingPreview | null;
} = {}): ReactElement {
  return (
    <div data-product="tipping" className="flex min-h-dvh flex-col bg-muted text-foreground">
      <SkipToContentLink outlineTone="ring" />

      <StatlyProductBar current="tipping" currentHref={homeHref} />
      <ProductFrontHeader
        product="Tipping"
        homeHref={homeHref}
        joinHref={COMPS_LOGIN_HREF}
        signInHref={HUB_LOGIN_HREF}
      />

      <main id="main-content" tabIndex={-1} className="flex-1 outline-none">
        <BrandMasthead
          variant="cobalt"
          illustrationSrc="/brand/masthead-tipping.webp"
          illustrationClassName="opacity-60"
          ariaLabelledBy="tipping-hero-heading"
        >
          <div className="mt-4 max-w-2xl space-y-4">
            <h1 id="tipping-hero-heading" className="heading-hub text-balance">
              footy tipping with your mates.
            </h1>
            <p className="max-w-[54ch] font-sans text-base leading-relaxed sm:text-lg xl:max-w-[48ch]">
              Tip the winner of every AFL match, start a comp for your office or family, and see who
              tipped what once each game bounces.
            </p>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href={REGISTER_HREF} className={buttonStyles({ variant: 'primary', size: 'lg' })}>
              Start tipping
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
            <Link
              href={COMPS_LOGIN_HREF}
              className={buttonStyles({ variant: 'outline', size: 'lg' })}
            >
              Join a comp with a code
            </Link>
            <Link href={HUB_LOGIN_HREF} className={buttonStyles({ variant: 'ghost', size: 'lg' })}>
              Sign in to your comps
            </Link>
          </div>
        </BrandMasthead>

        <section
          aria-labelledby="tipping-rules-heading"
          className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
        >
          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-12">
            <div className="space-y-6">
              <div>
                <h2
                  id="tipping-rules-heading"
                  className="heading-section text-balance text-foreground"
                >
                  How tipping works
                </h2>
              </div>
              <NumberedSteps steps={RULES} />
            </div>

            <div className="space-y-6">
              {preview && preview.matches.length > 0 ? (
                <section
                  aria-labelledby="upcoming-round-heading"
                  className="ground-white border border-border bg-card p-4 sm:p-6"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 id="upcoming-round-heading" className="heading-card text-foreground">
                      {preview.season} ·{' '}
                      {roundName(roundIn(preview.round, preview.lastHomeAwayRound))}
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
                      Sign in to tip {roundName(roundIn(preview.round, preview.lastHomeAwayRound))}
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
                  <h2 id="tip-split-heading" className="heading-card text-foreground">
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

        <FeatureBand id="tipping-features-heading" title="Running a comp" cards={FEATURE_CARDS} />

        <StartCard
          id="tipping-start-heading"
          title="Start a comp"
          body="Create a comp and share the code, or join one with a code from your organiser."
          registerHref={REGISTER_HREF}
          signInHref={HUB_LOGIN_HREF}
        />
      </main>

      <ProductFrontFooter
        product="Tipping"
        homeHref={homeHref}
        tagline="Footy tipping comps for every AFL round."
        links={[
          { label: 'Sign in', href: HUB_LOGIN_HREF },
          { label: 'Create account', href: REGISTER_HREF },
          { label: 'Statly home', href: STATLY_PUBLIC_ORIGIN },
          { label: 'AFL Trades', href: `${STATLY_PUBLIC_ORIGIN}/afl` },
          { label: 'Statly Fantasy', href: STATLY_FANTASY_ORIGIN },
        ]}
      />
    </div>
  );
}
