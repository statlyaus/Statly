import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { FixtureRoundList } from '@/components/aflFixture/FixtureRoundList';
import { RoundPicker } from '@/components/aflFixture/RoundPicker';
import { roundLabel } from '@/components/tipping/tippingFormat';
import { EmptyState } from '@/components/ui/EmptyState';
import { logger } from '@/lib/logger';
import { parseFixtureRound } from '@/lib/matchMapper';
import { loadFixturePage, type FixturePageView } from '@/server/aflFixture/loadFixture';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = publicPageMetadata({
  title: 'AFL fixture and live scores | Statly',
  description: 'Every AFL match by round, with start times, venues and live scores.',
  path: '/fixture',
});

async function readFixture(round: number | null): Promise<FixturePageView | null> {
  try {
    return await loadFixturePage(round);
  } catch (error) {
    logger.error('The public AFL fixture could not be read', error as Error);
    return null;
  }
}

export default async function FixturePage({
  searchParams,
}: {
  searchParams: Promise<{ round?: string | string[] }>;
}): Promise<ReactElement> {
  const { round } = await searchParams;
  const view = await readFixture(parseFixtureRound(typeof round === 'string' ? round : null));
  const selected = view?.selected ?? null;

  return (
    <div className="ground-white bg-background text-foreground">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-10 lg:py-12">
        <div className="flex items-end justify-between gap-4">
          <h1 className="heading-page">
            {view && selected ? (
              <>
                {roundLabel(selected.round)}
                <span className="sr-only">, AFL fixture {view.season}</span>
              </>
            ) : (
              'AFL fixture'
            )}
          </h1>
          {selected?.timesSet ? (
            <p className="font-sans text-sm text-muted-foreground">Melbourne time</p>
          ) : null}
        </div>
        {view && selected ? (
          <>
            <RoundPicker rounds={view.rounds} selected={selected.round} />
            {selected.byes.length > 0 ? (
              <p className="font-sans text-sm text-muted-foreground">
                Bye: {selected.byes.join(', ')}
              </p>
            ) : null}
            <FixtureRoundList round={selected} />
          </>
        ) : view ? (
          <EmptyState
            title="No fixture yet"
            headingLevel={2}
            message="The AFL fixture for this season is not on Statly yet."
          />
        ) : (
          <EmptyState
            title="Fixture unavailable"
            headingLevel={2}
            message="The fixture did not load. Refresh the page in a minute."
          />
        )}
      </div>
    </div>
  );
}
