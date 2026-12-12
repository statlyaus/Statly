import { prisma } from '@/lib/prisma';
import { logger } from '@/lib/logger';
import { IN_ACTIVE_SEASON } from '@/server/leagues/activeSeason';

import { previousWaiverRunAt } from './nextWaiverRun';
import type { WaiverProcessingResult } from './WaiverProcessingService';

export { WAIVER_RUN_HOUR, WAIVER_RUN_TIME_ZONE, isWaiverRunHour } from './nextWaiverRun';

export interface ScheduledWaiverRun {
  ran: boolean;
  leagues: Array<{ leagueId: string } & WaiverProcessingResult>;
  /** Leagues whose processing threw; their claims stay pending and the next hourly tick retries them. */
  failedLeagueIds: string[];
  /** Leagues not started because the run used its time budget; the next hourly tick takes them. */
  deferredLeagueIds: string[];
}

/**
 * Stop starting leagues after this long, so the request ends inside the platform's function timeout
 * (about 30 seconds for the scheduled caller). A league already started runs to the end.
 */
export const WAIVER_RUN_BUDGET_MS = 20_000;

/**
 * Settles every claim that was due by the latest 6 am Melbourne run. Called hourly: the tick in the
 * 6 am hour does the day's run, and each later tick that day retries what it left (a league that
 * failed, was busy being scored, or was not reached in time). A claim that falls due after 6 am waits
 * for the next day's run, so claims still settle once a day, at 6 am or as soon after as possible.
 */
export async function processDueLeagueWaivers(
  now = new Date(),
  service?: Pick<import('./WaiverProcessingService').WaiverProcessingService, 'processLeague'>,
  options: { budgetMs?: number; clock?: () => number } = {}
): Promise<ScheduledWaiverRun> {
  const clock = options.clock ?? Date.now;
  const startedAt = clock();
  const budgetMs = options.budgetMs ?? WAIVER_RUN_BUDGET_MS;
  const dueBy = previousWaiverRunAt(now);

  // Oldest due claim first, so a league left behind by an earlier tick goes ahead of the others.
  const due = await prisma.teamAction.groupBy({
    by: ['leagueId'],
    where: {
      ...IN_ACTIVE_SEASON,
      actionType: 'WAIVER_CLAIM',
      status: 'PENDING',
      OR: [{ processingAt: null }, { processingAt: { lte: dueBy } }],
    },
    _min: { processingAt: true },
    orderBy: [{ _min: { processingAt: 'asc' } }, { leagueId: 'asc' }],
  });
  if (due.length === 0) {
    return { ran: false, leagues: [], failedLeagueIds: [], deferredLeagueIds: [] };
  }
  // Loaded only when a run happens, so an idle tick stays free of the service's dependencies.
  const processor =
    service ?? new (await import('./WaiverProcessingService')).WaiverProcessingService();

  const leagues: ScheduledWaiverRun['leagues'] = [];
  const failedLeagueIds: string[] = [];
  const deferredLeagueIds: string[] = [];
  // One league at a time, so a failure in one league never stops the others.
  for (const { leagueId } of due) {
    if (clock() - startedAt >= budgetMs) {
      deferredLeagueIds.push(leagueId);
      continue;
    }
    try {
      leagues.push({ leagueId, ...(await processor.processLeague({ leagueId, dueBy })) });
    } catch (error) {
      failedLeagueIds.push(leagueId);
      logger.error('Scheduled waiver processing failed for a league', {
        leagueId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { ran: true, leagues, failedLeagueIds, deferredLeagueIds };
}
