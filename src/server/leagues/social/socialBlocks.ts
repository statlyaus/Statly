// No 'server-only' here: the Socket.IO server imports this module outside Next.js.
import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';

type BlockClient = Pick<Prisma.TransactionClient, 'socialBlock'>;

/**
 * Which of these recipients have blocked the author. Nothing the author writes may reach them: no
 * notice, email, push or live event. Pass the transaction when there is one.
 */
export async function listUsersBlocking(
  authorUserId: string,
  recipientUserIds: readonly string[],
  client: BlockClient = prisma
): Promise<Set<string>> {
  if (recipientUserIds.length === 0) return new Set();
  const blocks = await client.socialBlock.findMany({
    where: { blockedUserId: authorUserId, blockerUserId: { in: [...recipientUserIds] } },
    select: { blockerUserId: true },
  });
  return new Set(blocks.map((block) => block.blockerUserId));
}

/** Everyone this coach has blocked, in any league. Every social read leaves their writing out. */
export async function listBlockedUserIds(
  viewerUserId: string,
  client: BlockClient = prisma
): Promise<string[]> {
  const blocks = await client.socialBlock.findMany({
    where: { blockerUserId: viewerUserId },
    select: { blockedUserId: true },
  });
  return blocks.map((block) => block.blockedUserId);
}

/** The members of one league this coach has blocked. */
export async function listBlockedMemberIds(
  leagueId: string,
  viewerUserId: string | null
): Promise<Set<string>> {
  const blockedUserIds = viewerUserId ? await listBlockedUserIds(viewerUserId) : [];
  if (blockedUserIds.length === 0) return new Set();
  const members = await prisma.leagueMember.findMany({
    where: { leagueId, userId: { in: blockedUserIds } },
    select: { id: true },
  });
  return new Set(members.map((member) => member.id));
}

/** Whether either coach has blocked the other: a DM between them is closed both ways. */
export async function isBlockedBetween(
  userId: string,
  otherUserId: string,
  client: BlockClient = prisma
): Promise<boolean> {
  const block = await client.socialBlock.findFirst({
    where: {
      OR: [
        { blockerUserId: userId, blockedUserId: otherUserId },
        { blockerUserId: otherUserId, blockedUserId: userId },
      ],
    },
    select: { id: true },
  });
  return block !== null;
}

/**
 * Leaves out chat messages a blocked coach wrote. Messages with no author are kept by name, because
 * SQL's `NOT IN` skips nulls. Put it in an `AND`: a page cursor also uses `OR`.
 */
export function chatNotWrittenBy(
  blockedUserIds: readonly string[]
): Prisma.SocialMessageWhereInput {
  if (blockedUserIds.length === 0) return {};
  return { OR: [{ authorUserId: null }, { authorUserId: { notIn: [...blockedUserIds] } }] };
}
