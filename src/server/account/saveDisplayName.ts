import { buildExternalUserEmail } from '@/lib/externalUserEmail';
import { prisma } from '@/lib/prisma';

/**
 * Saves the signed-in account's display name and returns what was stored. An account with no User
 * row yet (a first save straight after sign-up) gets one, the same way joining or creating a league
 * makes it; an existing row only has its display name changed. The person's name on every tipping
 * comp ladder changes with it, last season's comps included: there is no other way to change that.
 */
export async function saveAccountDisplayName(userId: string, displayName: string): Promise<string> {
  const saved = await prisma.$transaction(async (tx) => {
    const user = await tx.user.upsert({
      where: { id: userId },
      update: { displayName },
      create: {
        id: userId,
        email: buildExternalUserEmail(userId),
        passwordHash: 'firebase-auth',
        displayName,
        timeZone: 'Australia/Melbourne',
      },
      select: { displayName: true },
    });
    await tx.tippingCompMember.updateMany({ where: { userId }, data: { displayName } });
    return user;
  });
  return saved.displayName;
}
