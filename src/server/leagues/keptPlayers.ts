import type { PrismaClient } from '@prisma/client';

import { ACTIVE_SEASON_DRAFT } from '@/server/draft/activeSeasonDraft';
import { IN_ACTIVE_SEASON } from '@/server/leagues/activeSeason';

/**
 * Players a team has said it will keep, in leagues whose draft has not started. They sit in no roster
 * and no pick yet, so a read of those two alone calls them free agents. Once the draft starts each one
 * is either a pick or back in the pool.
 */
export function loadKeptPlayers(
  client: Pick<PrismaClient, 'leagueKeeper'>,
  { leagueIds, playerIds }: { leagueIds: readonly string[]; playerIds?: readonly string[] }
) {
  return client.leagueKeeper.findMany({
    where: {
      leagueId: { in: [...leagueIds] },
      ...(playerIds ? { playerId: { in: [...playerIds] } } : {}),
      member: { isActive: true },
      ...IN_ACTIVE_SEASON,
      league: {
        drafts: {
          none: {
            ...ACTIVE_SEASON_DRAFT.where,
            status: { in: ['LIVE', 'PAUSED', 'COMPLETED'] },
          },
        },
      },
    },
    select: {
      leagueId: true,
      playerId: true,
      memberId: true,
      member: { select: { userId: true, teamName: true } },
    },
  });
}
