import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { UpcomingFixtureStrip } from '@/components/aflFixture/UpcomingFixtureStrip';
import { FeaturedTradesStrip } from '@/components/aflTradesHome/FeaturedTradesStrip';
import { selectFeaturedTrades } from '@/components/aflTradesHome/featuredTrades';
import { BrandMasthead } from '@/components/brand/BrandMasthead';
import {
  STATLY_FANTASY_ORIGIN,
  STATLY_TIPPING_ORIGIN,
} from '@/components/navigation/statlyProducts';
import { buttonStyles, noTilt, textLinkStyles } from '@/components/ui/controlStyles';
import { logger } from '@/lib/logger';
import { isTradesOnlyMode } from '@/lib/tradesOnlyMode';
import { cn } from '@/lib/utils';
import { loadUpcomingFixture, type UpcomingFixture } from '@/server/aflFixture/loadFixture';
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

interface HubLink {
  readonly label: string;
  readonly href: string;
}

interface ProductHub {
  readonly name: string;
  readonly href: string;
  readonly openLabel: string;
  /** The card's marker drawing, in colours that suit its ground (style guide, "Drawings and pictures"). */
  readonly drawing: string;
  /** Card header ground (style guide, "Product chrome"). */
  readonly ground: 'ground-cobalt' | 'ground-ink' | 'ground-stone';
  readonly accent: 'accent-trades' | 'accent-fantasy' | 'accent-tipping';
  readonly tagline: string;
  /** Three things to do there, the likeliest first. */
  readonly actions: readonly [HubLink, HubLink, HubLink];
  readonly extra: HubLink;
}

const PRODUCT_HUBS: readonly ProductHub[] = [
  {
    name: 'AFL Trades',
    href: '/afl',
    openLabel: 'Open AFL Trades',
    drawing: '/brand/card-trades.svg',
    ground: 'ground-cobalt',
    accent: 'accent-trades',
    tagline: 'Who won every trade since 2019',
    actions: [
      { label: 'See every trade', href: '/afl/trades' },
      { label: 'Pick your club', href: '/afl#club-logos' },
      { label: 'Compare general managers', href: '/afl/trades/general-managers' },
    ],
    extra: { label: 'How trades are valued', href: '/afl/trades/method' },
  },
  {
    name: 'Statly Fantasy',
    href: STATLY_FANTASY_ORIGIN,
    openLabel: 'Open Fantasy',
    drawing: '/brand/card-fantasy.svg',
    ground: 'ground-ink',
    accent: 'accent-fantasy',
    tagline: 'Win your league on nine stats',
    actions: [
      { label: 'Create a league', href: `${STATLY_FANTASY_ORIGIN}/leagues/new` },
      { label: 'Join a league', href: `${STATLY_FANTASY_ORIGIN}/leagues/join` },
      { label: 'Renew a league', href: `${STATLY_FANTASY_ORIGIN}/commissioner` },
    ],
    extra: {
      label: 'Practise a draft against bots',
      href: `${STATLY_FANTASY_ORIGIN}/drafts/practice`,
    },
  },
  {
    name: 'Statly Tipping',
    href: STATLY_TIPPING_ORIGIN,
    openLabel: 'Open Tipping',
    drawing: '/brand/card-tipping.svg',
    ground: 'ground-stone',
    accent: 'accent-tipping',
    tagline: 'Tip the footy with your mates',
    actions: [
      { label: 'Start a comp', href: `${STATLY_TIPPING_ORIGIN}/tipping/comps#create-heading` },
      { label: 'Join a comp', href: `${STATLY_TIPPING_ORIGIN}/tipping/comps#join-heading` },
      { label: 'Renew a comp', href: `${STATLY_TIPPING_ORIGIN}/tipping/comps` },
    ],
    extra: { label: 'Enter your tips', href: `${STATLY_TIPPING_ORIGIN}/tipping/play` },
  },
];

const FIXTURE_WAIT_MS = 3_000;

/** The home page never waits long for the fixture, or fails without it. */
async function readUpcomingFixture(): Promise<UpcomingFixture | null> {
  if (isTradesOnlyMode({ STATLY_TRADES_ONLY: process.env.STATLY_TRADES_ONLY })) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timed out')), FIXTURE_WAIT_MS);
  });
  try {
    return await Promise.race([loadUpcomingFixture(), tooSlow]);
  } catch (error) {
    logger.error('The home page fixture could not be read', error as Error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Statly’s brand front door. Introduces the three connected AFL spaces — AFL Trades (`/afl`),
 * Statly Fantasy (`fantasy.statly.com.au`), and Statly Tipping (`tipping.statly.com.au`) — and
 * surfaces live trade highlights that lead into the dedicated AFL Trades hub.
 */
export default async function HomePage(): Promise<ReactElement> {
  const [trades, fixture] = await Promise.all([
    publicTradeStoryReads.listStories(),
    readUpcomingFixture(),
  ]);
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
          {PRODUCT_HUBS.map((hub, index) => (
            <Link
              key={hub.name}
              href={hub.href}
              className={buttonStyles({
                variant: index === 0 ? 'primary' : 'outline',
                size: 'lg',
              })}
            >
              {hub.openLabel}
            </Link>
          ))}
        </div>
      </BrandMasthead>

      {fixture ? <UpcomingFixtureStrip fixture={fixture} /> : null}

      <section
        aria-labelledby="statly-hubs-heading"
        className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-10 lg:py-16"
      >
        <h2 id="statly-hubs-heading" className="heading-section text-balance text-foreground">
          Choose where to start
        </h2>

        <div className="mt-8 grid gap-6 lg:grid-cols-3">
          {PRODUCT_HUBS.map((hub) => (
            <article
              key={hub.name}
              className="ground-white flex flex-col border border-border bg-card"
            >
              <div className={cn(hub.ground, 'p-4 sm:p-6')}>
                <Image
                  src={hub.drawing}
                  alt=""
                  width={360}
                  height={180}
                  unoptimized
                  className="mx-auto w-full max-w-90"
                />
                <h3 className="heading-card mt-6">{hub.name}</h3>
                <p className="mt-1 font-sans text-sm">{hub.tagline}</p>
              </div>

              <div className="flex flex-col p-4 sm:p-6">
                <ul className="space-y-3">
                  {hub.actions.map((action) => (
                    <li key={action.label}>
                      <Link
                        href={action.href}
                        className={cn(
                          buttonStyles({ variant: 'outline', size: 'md' }),
                          noTilt,
                          'w-full'
                        )}
                      >
                        {action.label}
                      </Link>
                    </li>
                  ))}
                </ul>
                <Link
                  href={hub.extra.href}
                  className={cn(standaloneLinkStyles, 'mt-3 self-center')}
                >
                  {hub.extra.label}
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
