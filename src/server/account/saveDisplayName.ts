import { buildExternalUserEmail } from '@/lib/externalUserEmail';
import { prisma } from '@/lib/prisma';

/**
 * Saves the signed-in account's display name and returns what was stored. An account with no User
 * row yet (a first save straight after sign-up) gets one, the same way joining or creating a league
 * makes it; an existing row only has its display name changed.
 */
export async function saveAccountDisplayName(userId: string, displayName: string): Promise<string> {
  const saved = await prisma.user.upsert({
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
  return saved.displayName;
}
