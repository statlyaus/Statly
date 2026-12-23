import type { Prisma } from '@prisma/client';

import { isDoubleForfeit } from '@/lib/leagues/forfeit';

import { isActivePrismaMembership } from './activeMembership';

type ScoredFinal = Parameters<typeof isDoubleForfeit>[0] & { id: string; finalizedAt: Date | null };

/**
 * For each final both teams forfeited, by matchup id: the finalists that had already left the league
 * when it was scored. Only such a final needs them, to send a team still in the league through ahead
 * of one that has left. A coach who leaves after it was scored does not count, so the bracket and the
 * premier never change afterwards.
 */
export async function loadDepartedFinalists(
  client: Pick<Prisma.TransactionClient, 'leagueMember'>,
  leagueId: string,
  finals: readonly ScoredFinal[]
): Promise<Map<string, string[]>> {
  const doubleForfeits = finals.filter(isDoubleForfeit);
  if (doubleForfeits.length === 0) return new Map();
  const finalistsOf = (final: ScoredFinal) =>
    [final.homeMemberId, final.awayMemberId].filter((id): id is string => id !== null);

  const members = await client.leagueMember.findMany({
    where: { leagueId, id: { in: doubleForfeits.flatMap(finalistsOf) } },
    select: { id: true, isActive: true, status: true, leftAt: true },
  });
  return new Map(
    doubleForfeits.map((final) => [
      final.id,
      finalistsOf(final).filter((id) => {
        const member = members.find((row) => row.id === id);
        if (!member) return true;
        if (isActivePrismaMembership(member)) return false;
        return !member.leftAt || !final.finalizedAt || member.leftAt <= final.finalizedAt;
      }),
    ])
  );
}
