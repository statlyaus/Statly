import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { BrandMasthead } from '@/components/brand/BrandMasthead';
import { TradesFrontPage } from '@/components/aflTradesHome/TradesFrontPage';
import { buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';

import { tradeBundleLoadFailed } from './trades/tradeBundleLoadFailed';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = publicPageMetadata({
  title: 'AFL trades, valued | Statly',
  description:
    'Every AFL trade since 2019: what each club gave and got, valued by what the players and picks went on to do.',
  path: '/afl',
});

export default async function AflHubPage(): Promise<ReactElement> {
  const trades = await publicTradeStoryReads.listStories();
  if (!trades.available && trades.reason === 'failed') tradeBundleLoadFailed();

  return (
    <div
      className={trades.available ? 'bg-background text-foreground' : 'bg-muted text-foreground'}
      data-surface={trades.available ? 'paper' : undefined}
    >
      <BrandMasthead ariaLabel="Statly AFL Trades" compact>
        <p className="m-0 max-w-[56ch] font-sans text-base leading-normal">
          Every AFL trade since 2019, valued by what the players and picks went on to do for the
          club that got them.
        </p>
      </BrandMasthead>
      {trades.available ? (
        <TradesFrontPage list={trades.value} />
      ) : (
        <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
          <header className="max-w-3xl">
            <h1 className="heading-page text-balance text-foreground">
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
