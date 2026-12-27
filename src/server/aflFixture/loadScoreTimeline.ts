import type { PrismaClient } from '@prisma/client';

import type { ScoreTimeline } from '@/lib/aflScoreTimeline';
import { prisma } from '@/lib/prisma';

/** Every score the live feed recorded for a match. No changes when it recorded none. */
export async function loadScoreTimeline(
  matchUid: string,
  client: Pick<PrismaClient, 'aflLiveScore' | 'aflLiveScoreChange'> = prisma
): Promise<ScoreTimeline> {
  const [changes, latest] = await Promise.all([
    client.aflLiveScoreChange.findMany({
      where: { matchUid },
      orderBy: { at: 'asc' },
      select: {
        homePoints: true,
        awayPoints: true,
        homeGoals: true,
        awayGoals: true,
        clock: true,
        percentComplete: true,
      },
    }),
    client.aflLiveScore.findUnique({ where: { matchUid }, select: { percentComplete: true } }),
  ]);
  return { changes, percentComplete: latest?.percentComplete ?? 0 };
}
