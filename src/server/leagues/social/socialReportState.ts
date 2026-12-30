import type { Prisma } from '@prisma/client';

import type { SocialReportContentType } from '@/types/social';

import type { LeagueSocialAccess } from './socialAccess';

/** `SocialReport.status` is a plain string column; these are the values in use. */
export type ClosedReportStatus = 'REMOVED' | 'DISMISSED' | 'CLOSED';

export interface ReportedContentKey {
  contentType: SocialReportContentType;
  contentId: string;
}

/**
 * Closes every open report on one piece of content and says how many it closed. The update takes the
 * rows' locks, so of two commissioners acting at once the second closes none. Call it before
 * touching the content itself: every path locks reports first, then content, so none can deadlock.
 */
export async function closeOpenReports(
  tx: Prisma.TransactionClient,
  access: LeagueSocialAccess,
  content: ReportedContentKey,
  resolution: { status: ClosedReportStatus; note?: string }
): Promise<number> {
  const { count } = await tx.socialReport.updateMany({
    where: {
      leagueId: access.leagueId,
      seasonId: access.seasonId,
      contentType: content.contentType,
      contentId: content.contentId,
      status: 'OPEN',
    },
    data: {
      status: resolution.status,
      resolvedByUserId: access.userId,
      resolvedAt: new Date(),
      resolutionNotes: resolution.note ?? null,
    },
  });
  return count;
}

/** The season is over: its reports leave with its chat, and nobody can review them any more. */
export async function closeSeasonReports(
  tx: Prisma.TransactionClient,
  input: { leagueId: string; seasonId: string; now: Date; note: string }
): Promise<void> {
  await tx.socialReport.updateMany({
    where: { leagueId: input.leagueId, seasonId: input.seasonId, status: 'OPEN' },
    data: { status: 'CLOSED', resolvedAt: input.now, resolutionNotes: input.note },
  });
}

/**
 * Open reports this commissioner may review: their league's active season, except reports about
 * something they wrote. A null author must be asked for by name, because SQL's `<>` skips nulls.
 */
export function reviewableReportsWhere(
  access: Pick<LeagueSocialAccess, 'leagueId' | 'seasonId' | 'userId'>
): Prisma.SocialReportWhereInput {
  return {
    leagueId: access.leagueId,
    seasonId: access.seasonId,
    status: 'OPEN',
    OR: [{ authorUserId: null }, { authorUserId: { not: access.userId } }],
  };
}

/** How many cases wait for this commissioner, and when the newest report came in. Others get none. */
export async function countReviewableCases(
  client: Pick<Prisma.TransactionClient, 'socialReport'>,
  access: Pick<LeagueSocialAccess, 'leagueId' | 'seasonId' | 'userId' | 'canManage'>
): Promise<{ count: number; latestReportAt: Date | null }> {
  if (!access.canManage) return { count: 0, latestReportAt: null };
  const reports = await client.socialReport.findMany({
    where: reviewableReportsWhere(access),
    orderBy: { createdAt: 'desc' },
    distinct: ['contentType', 'contentId'],
    select: { createdAt: true },
  });
  return { count: reports.length, latestReportAt: reports[0]?.createdAt ?? null };
}
