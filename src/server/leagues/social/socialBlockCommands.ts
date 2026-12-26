import 'server-only';

import { prisma } from '@/lib/prisma';
import type { BlockedCoach, SocialBlockResult } from '@/types/social';

import { requireLeagueSocialAccess } from './socialAccess';
import { SocialError } from './socialErrors';
import { blockCoachSchema } from './socialValidation';

/**
 * Blocks the coach behind a league member, in every league at once. The blocked coach is told
 * nothing. Notices they already caused leave the blocker's bell in the same transaction; new ones
 * are never written. Blocking again changes nothing.
 */
export async function blockCoach(
  leagueId: string,
  userId: string,
  input: unknown
): Promise<SocialBlockResult> {
  const parsed = blockCoachSchema.safeParse(input);
  if (!parsed.success) {
    throw new SocialError('VALIDATION', 'Coach is invalid', parsed.error.flatten());
  }
  await requireLeagueSocialAccess(leagueId, userId);
  // A coach who has left can still be blocked: their messages stay, and they may share another league.
  const target = await prisma.leagueMember.findFirst({
    where: { id: parsed.data.memberId, leagueId },
    select: { userId: true },
  });
  if (!target) throw new SocialError('NOT_FOUND', 'Coach not found');
  if (target.userId === userId) throw new SocialError('VALIDATION', 'You cannot block yourself');
  const pair = { blockerUserId: userId, blockedUserId: target.userId };

  return prisma.$transaction(async (tx) => {
    await tx.socialBlock.createMany({ data: [pair], skipDuplicates: true });
    const wroteIt = { is: { authorUserId: target.userId } };
    await tx.leagueNotification.deleteMany({
      where: {
        recipient: { userId },
        OR: [{ post: wroteIt }, { reply: wroteIt }, { message: wroteIt }],
      },
    });
    return tx.socialBlock.findUniqueOrThrow({
      where: { blockerUserId_blockedUserId: pair },
      select: { id: true },
    });
  });
}

/** The coaches this account has blocked, newest first, with their teams in leagues both are in. */
export async function listBlockedCoaches(userId: string): Promise<{ blocks: BlockedCoach[] }> {
  const blocks = await prisma.socialBlock.findMany({
    where: { blockerUserId: userId },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
  });
  const blockedUserIds = blocks.map((block) => block.blockedUserId);
  if (blockedUserIds.length === 0) return { blocks: [] };
  const [users, teams] = await Promise.all([
    prisma.user.findMany({
      where: { id: { in: blockedUserIds } },
      select: { id: true, displayName: true },
    }),
    prisma.leagueMember.findMany({
      where: {
        userId: { in: blockedUserIds },
        isActive: true,
        league: { members: { some: { userId, isActive: true } } },
      },
      orderBy: [{ joinedAt: 'desc' }, { id: 'asc' }],
      select: { userId: true, teamName: true },
    }),
  ]);
  const displayNames = new Map(users.map((user) => [user.id, user.displayName]));
  return {
    blocks: blocks.map((block) => ({
      id: block.id,
      displayName: displayNames.get(block.blockedUserId) || 'Former member',
      // One coach often uses the same team name in several leagues.
      teamNames: [
        ...new Set(
          teams.filter((team) => team.userId === block.blockedUserId).map((team) => team.teamName)
        ),
      ],
      blockedAt: block.createdAt.toISOString(),
    })),
  };
}

/** Lifts one of the caller's own blocks. Anyone else's reads as not found. */
export async function unblockCoach(userId: string, blockId: string): Promise<{ id: string }> {
  const { count } = await prisma.socialBlock.deleteMany({
    where: { id: blockId, blockerUserId: userId },
  });
  if (count === 0) throw new SocialError('NOT_FOUND', 'That coach is not on your blocked list.');
  return { id: blockId };
}
