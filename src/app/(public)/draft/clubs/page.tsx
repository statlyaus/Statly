import type { Metadata } from 'next';

import { DraftArchiveUnavailableState } from '@/components/draft/DraftArchiveUnavailableState';
import { DraftHubState } from '@/components/draft/DraftHubState';
import { DraftClubsDirectory } from '@/components/draft/DraftClubsDirectory';
import { getDraftTradeReleaseAvailability, listDraftClubs } from '@/lib/draftTrades/read';
import { logger } from '@/lib/logger';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'AFL club trade records | Statly',
};

export default async function DraftClubsPage() {
  try {
    const clubs = await listDraftClubs();

    if (clubs.length === 0) {
      return (
        <DraftArchiveUnavailableState availability={await getDraftTradeReleaseAvailability()} />
      );
    }

    return <DraftClubsDirectory clubs={clubs} />;
  } catch (error) {
    logger.error('Draft clubs archive read failed', error);
    return (
      <DraftHubState
        variant="error"
        title="Club trade records could not be loaded"
        description="The public club directory is temporarily unavailable. Retry the directory to load the latest imported records."
        actionHref="/draft/clubs"
        actionLabel="Retry clubs"
      />
    );
  }
}
