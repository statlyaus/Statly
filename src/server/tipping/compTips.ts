/**
 * Tips that count in one comp only. The usual tips (Tip) stay the base; TippingCompTip holds what
 * differs. The rules are in docs/domain/tipping.md, "Different tips in one comp".
 */
import type { Prisma, PrismaClient } from '@prisma/client';

import { aflMatchJoinKey } from '@/server/etl/aflMatchJoinKey';

import { type loadSeasonFixture } from './fixture';
import type { StoredTip } from './scoring';

/** The same for both rows of a match whose home and away swapped. */
export const gameKey = (matchUid: string) => aflMatchJoinKey(matchUid) ?? matchUid;

/** The tips that count in a comp: the usual ones, less every game the comp has its own tip on. */
export function compTips<T extends StoredTip>(usual: readonly T[], own: readonly T[]): T[] {
  const ownGames = new Set(own.map((tip) => gameKey(tip.matchUid)));
  return [...usual.filter((tip) => !ownGames.has(gameKey(tip.matchUid))), ...own];
}

/** Whether the tipster picks their own tips in this comp, and the comp's season. Null for no member. */
export async function loadOwnTipsMembership(
  client: Pick<PrismaClient, 'tippingCompMember'>,
  input: { userId: string; compId: string }
) {
  return client.tippingCompMember.findUnique({
    where: { compId_userId: { compId: input.compId, userId: input.userId } },
    select: { ownTips: true, comp: { select: { id: true, name: true, season: true } } },
  });
}

/**
 * Puts a tipster back on their usual tips in one comp, for every match still to start by the
 * database's clock. A tip on a match that has started stays, so nothing is scored again. Once a round
 * has started, so does a tip when it or the usual tip under it has a margin: the switch would move the
 * margin to another match after the first result is known. The caller holds the User row's lock, as every save of these tips does.
 */
export async function clearOpenCompTips(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    compId: string;
    fixture: Awaited<ReturnType<typeof loadSeasonFixture>>;
  }
): Promise<void> {
  const own = await tx.tippingCompTip.findMany({
    where: { compId: input.compId, userId: input.userId },
    select: { id: true, matchUid: true, margin: true },
  });
  if (own.length === 0) return;
  const usual = await tx.tip.findMany({
    where: { userId: input.userId, margin: { not: null } },
    select: { matchUid: true },
  });
  const usualMargins = new Set(usual.map((tip) => gameKey(tip.matchUid)));
  const [{ now }] = await tx.$queryRaw<{ now: Date }[]>`
    SELECT (clock_timestamp() AT TIME ZONE 'UTC') AS now`;
  // By game, so a tip left on the row from before a home and away swap goes too.
  const live = new Map(input.fixture.map((match) => [gameKey(match.matchUid), match]));
  const startedRounds = new Set(
    input.fixture.filter((match) => match.startTimeUtc <= now).map((match) => match.round)
  );
  const ids = own
    .filter((tip) => {
      const game = gameKey(tip.matchUid);
      const match = live.get(game);
      if (!match || match.startTimeUtc <= now) return false;
      const hasMargin = tip.margin !== null || usualMargins.has(game);
      return !hasMargin || !startedRounds.has(match.round);
    })
    .map((tip) => tip.id);
  await tx.tippingCompTip.deleteMany({ where: { id: { in: ids } } });
}
