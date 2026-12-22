import { DraftStatus, type Prisma } from '@prisma/client';

import { logger } from '@/lib/logger';
import { findActiveSeasonDraft } from '@/server/draft/activeSeasonDraft';
import { cancelDraftStart, scheduleDraftStart } from '@/server/queue/draftQueue';

type DraftReader = { draft: Pick<Prisma.TransactionClient['draft'], 'findFirst'> };

export type DraftStartScheduleSyncOutcome = 'scheduled' | 'cancelled' | 'none' | 'failed';

/**
 * Brings a league's draft start jobs in line with its saved start time, after a settings save
 * (which may have just created the draft through setup convergence). A SCHEDULED draft with a
 * future start time gets its start job replaced; one whose start time was cleared loses its jobs.
 * The lobby is already open as COUNTDOWN for a converged draft, so only the start job is queued.
 *
 * Best-effort: a failure is logged and never fails the save. The worker's scheduled-start pass
 * reads Prisma every tick and is the backstop for a job that was never queued.
 */
export async function syncDraftStartJobs(input: {
  client: DraftReader;
  leagueId: string;
  now?: Date;
}): Promise<DraftStartScheduleSyncOutcome> {
  const { client, leagueId } = input;
  try {
    const draft = await findActiveSeasonDraft(client, leagueId, {
      id: true,
      status: true,
      league: { select: { settings: { select: { startAt: true, pickSeconds: true } } } },
    });
    if (!draft || draft.status !== DraftStatus.SCHEDULED) return 'none';

    const settings = draft.league.settings;
    if (!settings.startAt) {
      await cancelDraftStart(draft.id);
      return 'cancelled';
    }

    const now = input.now ?? new Date();
    if (settings.startAt.getTime() <= now.getTime()) return 'none';

    await scheduleDraftStart(
      { draftId: draft.id, leagueId },
      settings.startAt,
      settings.pickSeconds * 1000,
      true
    );
    return 'scheduled';
  } catch (error) {
    logger.error('Failed to sync draft start jobs after a settings save', {
      leagueId,
      error: error instanceof Error ? error.message : String(error),
    });
    return 'failed';
  }
}
