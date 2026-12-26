import { prisma } from '@/lib/prisma';
import { ensureAccountRow } from './accountRow';

/**
 * Saves the signed-in account's display name and returns what was stored. An account with no User
 * row yet (a first save straight after sign-up) gets one, the same way joining or creating a league
 * makes it; an existing row only has its display name changed. The person's name on every tipping
 * comp ladder changes with it, last season's comps included: there is no other way to change that.
 * Null, with nothing saved, when the account has been deleted, also while this waited.
 */
export async function saveAccountDisplayName(
  userId: string,
  displayName: string
): Promise<string | null> {
  return prisma.$transaction(async (tx) => {
    if (!(await ensureAccountRow(tx, userId, displayName))) return null;
    const user = await tx.user.update({
      where: { id: userId },
      data: { displayName },
      select: { displayName: true },
    });
    await tx.tippingCompMember.updateMany({ where: { userId }, data: { displayName } });
    return user.displayName;
  });
}
