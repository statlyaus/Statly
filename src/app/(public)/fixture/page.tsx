import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { FixtureControls } from '@/components/aflFixture/FixtureControls';
import { FixtureRoundList } from '@/components/aflFixture/FixtureRoundList';
import { RoundPicker } from '@/components/aflFixture/RoundPicker';
import { ZoneNote } from '@/components/aflFixture/ZoneNote';
import { roundLabel } from '@/components/tipping/tippingFormat';
import { EmptyState } from '@/components/ui/EmptyState';
import { logger } from '@/lib/logger';
import { parseFixtureRound } from '@/lib/matchMapper';
import { loadFixturePage, type FixturePageView } from '@/server/aflFixture/loadFixture';

import { FixtureShell } from './FixtureShell';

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
    <FixtureShell>
      <div className="flex flex-wrap items-center justify-between gap-4">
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
        {view && selected ? <FixtureControls clubs={view.clubs} /> : null}
      </div>
      {view && selected ? (
        <>
          <RoundPicker rounds={view.rounds} selected={selected.round} />
          {selected.byes.length > 0 || selected.timesSet ? (
            <div className="flex flex-wrap justify-between gap-x-6 gap-y-1 font-sans text-sm text-muted-foreground">
              {selected.timesSet ? (
                <p>
                  <ZoneNote />
                </p>
              ) : null}
              {selected.byes.length > 0 ? <p>Bye: {selected.byes.join(', ')}</p> : null}
            </div>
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
    </FixtureShell>
  );
}
