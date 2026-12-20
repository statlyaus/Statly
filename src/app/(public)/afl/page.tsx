import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { TradesFrontPage } from '@/components/aflTradesHome/TradesFrontPage';
import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = publicPageMetadata({
  title: 'AFL trades, valued | Statly',
  description:
    'Every AFL trade since 2019: what each club gave and got, valued by what the players and picks went on to do.',
  path: '/afl',
});

function AflTradesMasthead() {
  return (
    <section
      aria-label="Statly AFL Trades"
      data-illustration
      className="ground-cobalt relative overflow-hidden"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a decorative SVG cropped by CSS */}
      <img
        src="/brand/masthead-mcg.svg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 hidden h-full w-full object-cover object-bottom sm:block"
      />
      <div className="relative mx-auto grid max-w-6xl gap-4 px-4 py-8 sm:px-6 lg:px-10">
        <div className="relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- a decorative SVG cropped by CSS */}
          <img
            src="/brand/masthead-mcg.svg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute -top-8 bottom-0 -right-4 -left-4 h-[calc(100%+2rem)] w-[calc(100%+2rem)] max-w-none object-cover object-right-bottom sm:hidden"
          />
          <p className="relative m-0 justify-self-start pt-[0.3em]">
            <StatlyWordmark size="mast" className="mb-[0.12em] -ml-[0.034em]" />
          </p>
        </div>
        <p className="m-0 max-w-[56ch] font-sans text-base leading-normal">
          Every AFL trade since 2019, valued by what the players and picks went on to do for the
          club that got them.
        </p>
      </div>
    </section>
  );
}

/**
 * The dedicated AFL Trades hub. Hosts the full trade front page (hero, club badges, Jeremy Cameron
 * record deal, featured trades, trade ladder, general manager board, biggest wins deck, and
 * season-by-season breakdown) while `/afl/trades` serves the full filterable trade list.
 */
export default async function AflHubPage(): Promise<ReactElement> {
  const trades = await publicTradeStoryReads.listStories();

  return (
    <div
      className={trades.available ? 'bg-background text-foreground' : 'bg-muted text-foreground'}
      data-surface={trades.available ? 'paper' : undefined}
    >
      <AflTradesMasthead />
      {trades.available ? (
        <TradesFrontPage list={trades.value} />
      ) : (
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
          <header className="max-w-3xl">
            <h1 className="text-balance font-display text-4xl font-bold leading-tight text-foreground sm:text-5xl">
              Which club came out ahead in every AFL trade since 2019
            </h1>
            <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-1">
              <Link href="/afl/trades" className={buttonStyles({ variant: 'primary' })}>
                See every trade
                <ArrowRight className="size-5" aria-hidden="true" />
              </Link>
              <Link
                href="/afl/trades/method"
                className={`inline-flex min-h-11 items-center rounded-cut text-sm font-semibold text-foreground underline decoration-muted-foreground/50 underline-offset-4 transition hover:decoration-foreground ${focusOutline}`}
              >
                How this works
              </Link>
            </div>
          </header>
        </div>
      )}
    </div>
  );
}
