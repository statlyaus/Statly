import type { Metadata } from 'next';
import type { ReactElement } from 'react';

import { publicPageMetadata } from '@/app/siteMetadata';
import { LadderTable } from '@/components/aflFixture/LadderTable';
import { EmptyState } from '@/components/ui/EmptyState';
import { logger } from '@/lib/logger';
import { loadLadder } from '@/server/aflFixture/loadMatch';

import { FixtureShell, FixtureUnavailable } from '../FixtureShell';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = publicPageMetadata({
  title: 'AFL ladder | Statly',
  description:
    'The AFL ladder with percentage, premiership points and each club’s last five results.',
  path: '/fixture/ladder',
});

export default async function LadderPage(): Promise<ReactElement> {
  const view = await loadLadder().catch((error: unknown) => {
    logger.error('The AFL ladder could not be read', error as Error);
    return undefined;
  });
  if (view === undefined) return <FixtureUnavailable what="Ladder" />;
  return (
    <FixtureShell>
      <div className="space-y-2">
        <h1 className="heading-page">{view ? `${view.ladderSeason} AFL ladder` : 'AFL ladder'}</h1>
        {view && view.ladderSeason < view.currentSeason ? (
          <p className="font-sans text-sm text-muted-foreground">
            How the {view.ladderSeason} home-and-away season finished. The {view.currentSeason}{' '}
            ladder starts with its first result.
          </p>
        ) : null}
      </div>
      {view ? (
        <LadderTable rows={view.rows} />
      ) : (
        <EmptyState message="The ladder starts with the season’s first result." />
      )}
    </FixtureShell>
  );
}
