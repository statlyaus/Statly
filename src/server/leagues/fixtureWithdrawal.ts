import type { Prisma } from '@prisma/client';

/**
 * Puts a published league back in setup before its draft, because a team has left: joining opens
 * again and the commissioner publishes a new fixture for the teams then in the league. Returns true
 * when there was a published fixture to withdraw.
 *
 * The caller holds the League row lock, which publication, joining and the draft start also take, and
 * has checked that the draft has not started. A season that is ACTIVE has scored a round and COMPLETE
 * is over, so neither is withdrawn.
 *
 * The new rules version is what hides the old fixture: every reader takes the rounds at the league's
 * current version (`currentFixtureRoundWhere`), and none exist at this one. The old rounds stay stored
 * until the next publication deletes them.
 */
export async function withdrawPublishedFixture(
  tx: Pick<Prisma.TransactionClient, 'leagueSettings'>,
  leagueId: string
): Promise<boolean> {
  const { count } = await tx.leagueSettings.updateMany({
    where: { league: { id: leagueId }, competitionStatus: { in: ['PUBLISHED', 'PENDING'] } },
    data: {
      competitionStatus: 'SETUP',
      competitionPublishedAt: null,
      scoringSettingsLockedAt: null,
      competitionRulesVersion: { increment: 1 },
    },
  });
  return count > 0;
}
