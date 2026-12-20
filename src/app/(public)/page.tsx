import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { FeaturedTradesStrip } from '@/components/aflTradesHome/FeaturedTradesStrip';
import { selectFeaturedTrades } from '@/components/aflTradesHome/featuredTrades';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import {
  STATLY_FANTASY_ORIGIN,
  STATLY_TIPPING_ORIGIN,
} from '@/components/navigation/statlyProducts';
import StatlyIcon, { type StatlyIconName } from '@/components/ui/StatlyIcon';
import { badgeStyles, buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = publicPageMetadata({
  title: 'Statly | AFL trades, fantasy and tipping',
  description:
    'One home for AFL trade valuations since 2019, category head-to-head AFL fantasy leagues, and footy tipping comps.',
  path: '/',
});

interface ProductHubCard {
  readonly tag: string;
  readonly name: string;
  readonly icon: StatlyIconName;
  readonly summary: string;
  readonly highlights: readonly string[];
  readonly primaryCta: { readonly label: string; readonly href: string };
  readonly secondaryCta: { readonly label: string; readonly href: string };
}

const PRODUCT_HUBS: readonly ProductHubCard[] = [
  {
    tag: 'Trade hub',
    name: 'AFL Trades',
    icon: 'trade',
    summary:
      'Every AFL trade since 2019 valued by what the players and picks actually went on to deliver for the club that got them.',
    highlights: [
      'Club trade ladders and biggest wins by season',
      'General manager rankings across modern trade periods',
      'Deep-dive trade stories and transparent PAV methodology',
    ],
    primaryCta: { label: 'Open AFL Trades', href: '/afl' },
    secondaryCta: { label: 'See every trade', href: '/afl/trades' },
  },
  {
    tag: 'Fantasy leagues',
    name: 'Statly Fantasy',
    icon: 'bolt',
    summary:
      'Draft your AFL squad, set your weekly 22, and compete head to head across nine real Footywire stat categories.',
    highlights: [
      'Live snake and auction drafts with instant reconnect',
      'Nine default stat categories or your league’s own mix',
      'Waivers, trade review, live scoring and commissioner desk',
    ],
    primaryCta: { label: 'Open Fantasy', href: STATLY_FANTASY_ORIGIN },
    secondaryCta: { label: 'Join with invite code', href: `${STATLY_FANTASY_ORIGIN}/leagues/join` },
  },
  {
    tag: 'Footy tipping',
    name: 'Statly Tipping',
    icon: 'footy',
    summary:
      'Tip the winner of every AFL match, run private comps for work or mates, and see how tips split once each match bounces.',
    highlights: [
      'One set of tips counts across every comp you join',
      'Each match locks at its own bounce — never lose Sunday to Thursday',
      'Margin tie-breaks, streaks and configurable comp rules',
    ],
    primaryCta: { label: 'Open Tipping', href: STATLY_TIPPING_ORIGIN },
    secondaryCta: { label: 'Join a comp', href: `${STATLY_TIPPING_ORIGIN}/tipping/comps` },
  },
] as const;

const WEEKLY_RHYTHM = [
  {
    number: '01',
    title: 'Match week: Tipping & Fantasy',
    body: 'Lock your weekly AFL tips before each match bounces and track live nine-category fantasy matchups across the weekend.',
  },
  {
    number: '02',
    title: 'Between rounds: Comps & waivers',
    body: 'Check comp ladders once official results settle, work the fantasy waiver wire, and negotiate trades with your league.',
  },
  {
    number: '03',
    title: 'All year: AFL Trade outcomes',
    body: 'Measure every AFL club and general manager against realised on-field output across every trade since 2019.',
  },
] as const;

/**
 * Statly’s brand front door. Introduces the three connected AFL spaces — AFL Trades (`/afl`),
 * Statly Fantasy (`fantasy.statly.com.au`), and Statly Tipping (`tipping.statly.com.au`) — and
 * surfaces live trade highlights that lead into the dedicated AFL Trades hub.
 */
export default async function HomePage(): Promise<ReactElement> {
  const trades = await publicTradeStoryReads.listStories();
  const featuredTrades = trades.available
    ? selectFeaturedTrades(trades.value.stories, { count: 4 })
    : [];

  return (
    <div className="bg-muted text-foreground">
      <section
        aria-labelledby="statly-home-heading"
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
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- decorative SVG cropped by CSS */}
            <img
              src="/brand/masthead-mcg.svg"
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
              id="statly-home-heading"
              className="text-balance font-display text-[clamp(2rem,5vw,3.5rem)] font-black leading-[0.95] tracking-[-0.04em]"
            >
              afl trades, fantasy and tipping.
            </h1>
            <p className="max-w-[54ch] font-sans text-base leading-relaxed sm:text-lg">
              One AFL platform with three focused spaces: trade valuations since 2019, category
              head-to-head fantasy leagues, and footy tipping comps with your mates.
            </p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/afl" className={buttonStyles({ variant: 'primary', size: 'lg' })}>
              Explore AFL Trades
              <ArrowRight className="size-5" aria-hidden="true" />
            </Link>
            <Link
              href={STATLY_FANTASY_ORIGIN}
              className={buttonStyles({ variant: 'outline', size: 'lg' })}
            >
              Open Fantasy
            </Link>
            <Link
              href={STATLY_TIPPING_ORIGIN}
              className={buttonStyles({ variant: 'outline', size: 'lg' })}
            >
              Open Tipping
            </Link>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="statly-hubs-heading"
        className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
      >
        <div className="max-w-2xl">
          <p className="font-hand text-2xl font-bold text-primary">Three spaces, one AFL home</p>
          <h2
            id="statly-hubs-heading"
            className="mt-1 text-balance font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl"
          >
            Choose where to start
          </h2>
          <p className="mt-2 font-sans text-base leading-relaxed text-muted-foreground">
            Each product has its own dedicated hub and navigation, while staying one click apart
            across the Statly network.
          </p>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {PRODUCT_HUBS.map((hub) => (
            <article
              key={hub.name}
              className="ground-white flex flex-col justify-between border border-border bg-card p-6"
            >
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span className={badgeStyles({ tone: 'brand', size: 'sm' })}>{hub.tag}</span>
                  <span className="text-primary" aria-hidden="true">
                    <StatlyIcon name={hub.icon} className="size-6" />
                  </span>
                </div>
                <h3 className="mt-4 font-display text-2xl font-black tracking-[-0.02em] text-foreground">
                  {hub.name}
                </h3>
                <p className="mt-2 font-sans text-sm leading-relaxed text-muted-foreground">
                  {hub.summary}
                </p>
                <ul className="mt-4 space-y-2 border-t border-border pt-4 font-sans text-sm text-foreground">
                  {hub.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-2 inline-block size-1.5 shrink-0 bg-primary"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-4">
                <Link
                  href={hub.primaryCta.href}
                  className={buttonStyles({ variant: 'outline', size: 'md' })}
                >
                  {hub.primaryCta.label}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link href={hub.secondaryCta.href} className={textLinkStyles}>
                  {hub.secondaryCta.label}
                </Link>
              </div>
            </article>
          ))}
        </div>
      </section>

      {featuredTrades.length > 0 ? (
        <section
          aria-label="Featured AFL trades"
          className="ground-white border-y border-border bg-background"
          data-surface="paper"
        >
          <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16">
            <FeaturedTradesStrip
              trades={featuredTrades}
              titleClassName="font-display text-3xl font-black tracking-[-0.03em] sm:text-4xl"
            />
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link href="/afl" className={buttonStyles({ variant: 'primary', size: 'md' })}>
                Open AFL Trades hub
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link href="/afl/stories/jeremy-cameron" className={textLinkStyles}>
                Read the Jeremy Cameron story
              </Link>
              <Link href="/afl/trades/general-managers" className={textLinkStyles}>
                General manager rankings
              </Link>
            </div>
          </div>
        </section>
      ) : null}

      <section
        aria-labelledby="statly-week-heading"
        className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
      >
        <div className="max-w-2xl">
          <h2
            id="statly-week-heading"
            className="font-display text-3xl font-black tracking-[-0.03em] text-foreground sm:text-4xl"
          >
            Built for the full AFL calendar
          </h2>
          <p className="mt-2 font-sans text-base leading-relaxed text-muted-foreground">
            From Thursday night bounce to October trade period, every Statly product runs on real
            AFL fixtures, results and player data.
          </p>
        </div>

        <ol className="mt-8 grid gap-6 md:grid-cols-3">
          {WEEKLY_RHYTHM.map((step) => (
            <li
              key={step.number}
              className="ground-white flex flex-col gap-3 border border-border bg-card p-6"
            >
              <span className="font-display text-2xl font-black leading-none text-primary tabular-nums">
                {step.number}
              </span>
              <h3 className="font-display text-lg font-extrabold text-foreground">{step.title}</h3>
              <p className="font-sans text-sm leading-relaxed text-muted-foreground">{step.body}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
