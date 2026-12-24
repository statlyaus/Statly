import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { FeaturedTradesStrip } from '@/components/aflTradesHome/FeaturedTradesStrip';
import { selectFeaturedTrades } from '@/components/aflTradesHome/featuredTrades';
import { BrandMasthead } from '@/components/brand/BrandMasthead';
import {
  STATLY_FANTASY_ORIGIN,
  STATLY_TIPPING_ORIGIN,
} from '@/components/navigation/statlyProducts';
import StatlyIcon, { type StatlyIconName } from '@/components/ui/StatlyIcon';
import { buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = publicPageMetadata({
  title: 'Statly | AFL trades, fantasy and tipping',
  description:
    'Which club won every AFL trade since 2019, fantasy leagues won on stat categories, and footy tipping comps.',
  path: '/',
});

/** A link on its own line: underlined at rest, because no row or name around it says it is one. */
const standaloneLinkStyles = cn(
  textLinkStyles,
  'inline-flex min-h-11 items-center text-sm decoration-current'
);

interface ProductHubCard {
  readonly name: string;
  readonly icon: StatlyIconName;
  /** The product's colour (style guide, "Product colours"): the card's head and the hero button. */
  readonly ground: 'ground-cobalt' | 'ground-red' | 'ground-sun';
  readonly accent: 'accent-trades' | 'accent-fantasy' | 'accent-tipping';
  readonly summary: string;
  readonly highlights: readonly string[];
  readonly primaryCta: { readonly label: string; readonly href: string };
  readonly secondaryCta: { readonly label: string; readonly href: string };
}

const PRODUCT_HUBS: readonly ProductHubCard[] = [
  {
    name: 'AFL Trades',
    icon: 'trade',
    ground: 'ground-cobalt',
    accent: 'accent-trades',
    summary:
      'Every AFL trade since 2019, valued by what the players and picks went on to do for the club that got them.',
    highlights: [
      'A ladder of clubs and the biggest wins each season',
      'Every general manager ranked on their trades',
      'The full story of each big trade, and how the values are worked out',
    ],
    primaryCta: { label: 'Open AFL Trades', href: '/afl' },
    secondaryCta: { label: 'See every trade', href: '/afl/trades' },
  },
  {
    name: 'Statly Fantasy',
    icon: 'bolt',
    ground: 'ground-red',
    accent: 'accent-fantasy',
    summary:
      'Draft a squad, pick your 22 each round and play one opponent across nine stat categories.',
    highlights: [
      'Live snake drafts that survive a dropped connection',
      'Nine default categories, or your league picks its own',
      'Waivers, trades and a commissioner desk',
    ],
    primaryCta: { label: 'Open Fantasy', href: STATLY_FANTASY_ORIGIN },
    secondaryCta: { label: 'Join with invite code', href: `${STATLY_FANTASY_ORIGIN}/leagues/join` },
  },
  {
    name: 'Statly Tipping',
    icon: 'footy',
    ground: 'ground-sun',
    accent: 'accent-tipping',
    summary:
      'Tip the winner of every AFL match, run a comp for work or your mates, and see how the tips split once each match starts.',
    highlights: [
      'One set of tips counts in every comp you join',
      'Each match locks at its own start time, so Thursday night never locks Sunday',
      'Each comp sets its own rules for missed tips and bonuses',
    ],
    primaryCta: { label: 'Open Tipping', href: STATLY_TIPPING_ORIGIN },
    secondaryCta: { label: 'Join a comp', href: `${STATLY_TIPPING_ORIGIN}/tipping/comps` },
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
      <BrandMasthead ariaLabelledBy="statly-home-heading">
        <div className="mt-4 max-w-2xl space-y-4">
          <h1 id="statly-home-heading" className="heading-hub text-balance">
            afl trades, fantasy and tipping.
          </h1>
          <p className="max-w-[54ch] font-sans text-base xl:max-w-[48ch] leading-relaxed sm:text-lg">
            See which club won every AFL trade since 2019, run a fantasy league won on stat
            categories, or start a tipping comp with your mates.
          </p>
        </div>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          {PRODUCT_HUBS.map((hub) => (
            <Link
              key={hub.name}
              href={hub.primaryCta.href}
              className={cn(buttonStyles({ variant: 'primary', size: 'lg' }), hub.accent)}
            >
              {hub.primaryCta.label}
            </Link>
          ))}
        </div>
      </BrandMasthead>

      <section
        aria-labelledby="statly-hubs-heading"
        className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
      >
        <div className="max-w-2xl">
          <h2 id="statly-hubs-heading" className="heading-section text-balance text-foreground">
            Choose where to start
          </h2>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {PRODUCT_HUBS.map((hub) => (
            <article
              key={hub.name}
              className="ground-white flex flex-col border border-border bg-card"
            >
              <div className={cn(hub.ground, 'flex items-center justify-between gap-3 px-6 py-4')}>
                <h3 className="heading-card">{hub.name}</h3>
                <StatlyIcon name={hub.icon} className="size-6 shrink-0" />
              </div>
              <div className="flex-1 p-6">
                <p className="font-sans text-sm leading-relaxed text-muted-foreground">
                  {hub.summary}
                </p>
                <ul className="mt-4 space-y-2 border-t border-border pt-4 font-sans text-sm text-foreground">
                  {hub.highlights.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-2 inline-block size-1.5 shrink-0 bg-foreground"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mx-6 flex flex-col items-start gap-2 border-t border-border py-4">
                <Link
                  href={hub.primaryCta.href}
                  className={buttonStyles({ variant: 'outline', size: 'md' })}
                >
                  {hub.primaryCta.label}
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Link>
                <Link href={hub.secondaryCta.href} className={standaloneLinkStyles}>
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
            <FeaturedTradesStrip trades={featuredTrades} />
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2">
              <Link href="/afl" className={buttonStyles({ variant: 'primary', size: 'md' })}>
                Open AFL Trades hub
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
              <Link href="/afl/stories/jeremy-cameron" className={standaloneLinkStyles}>
                Read the Jeremy Cameron story
              </Link>
              <Link href="/afl/trades/general-managers" className={standaloneLinkStyles}>
                General manager rankings
              </Link>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
