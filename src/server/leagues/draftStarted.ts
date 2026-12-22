import { DraftStatus, type Prisma } from '@prisma/client';

import { findActiveSeasonDraft } from '@/server/draft/activeSeasonDraft';

/** The draft fields that say whether a league's draft has started. */
export const DRAFT_STARTED_SELECT = {
  status: true,
  startedAt: true,
  lobbyStatus: true,
  _count: { select: { picks: true } },
} satisfies Prisma.DraftSelect;

export type DraftStartedFields = Prisma.DraftGetPayload<{ select: typeof DRAFT_STARTED_SELECT }>;

/**
 * The one test for "the draft has started", shared by member removal, joining and the settings
 * locks. A draft has started once it leaves SCHEDULED, starts, opens a live room or takes a pick.
 * Picks count on their own as a defence: no path should leave a SCHEDULED draft holding picks, but
 * if one ever does, the draft still counts as started. A COUNTDOWN lobby is still forming (draft
 * setup opens every lobby that way).
 */
export function hasDraftStarted(draft: DraftStartedFields | null | undefined): boolean {
  if (!draft) return false;
  return (
    draft.status !== DraftStatus.SCHEDULED ||
    draft.startedAt !== null ||
    draft.lobbyStatus === 'LIVE' ||
    draft._count.picks > 0
  );
}

/**
 * Reads the active season's draft and applies hasDraftStarted; false when that season has no draft.
 */
export async function readDraftStarted(
  client: Pick<Prisma.TransactionClient, 'draft'>,
  leagueId: string
): Promise<boolean> {
  return hasDraftStarted(await findActiveSeasonDraft(client, leagueId, DRAFT_STARTED_SELECT));
}
