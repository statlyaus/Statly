import type { Metadata } from 'next';

import RealTimeMatchCenter from '@/components/advanced/RealTimeMatchCenter';
import { logger } from '@/lib/logger';
import { loadFixturePage } from '@/server/aflFixture/loadFixture';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'AFL matches' };

export default async function MatchesPage() {
  // Live player stats still show when the fixture cannot be read.
  const fixture = await loadFixturePage(null).catch((error: unknown) => {
    logger.error('The Match Centre fixture could not be read', error as Error);
    return null;
  });

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="mb-4">
        <h1 className="heading-page">Match Centre</h1>
      </div>

      <RealTimeMatchCenter round={fixture?.selected ?? null} />
    </div>
  );
}
