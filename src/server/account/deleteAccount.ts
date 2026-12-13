import { prisma } from '@/lib/prisma';
import { adminAuth, firebaseAdminIsDisabled } from '@/lib/firebaseAdmin';
import { DEVELOPMENT_AUTH_USER_ID, isServerDevelopmentAuthEnabled } from '@/lib/devAuth';

export interface DeleteAccountResult {
  prismaOutcome: 'deleted' | 'anonymised' | 'not-found';
  firebaseDeleted: boolean;
}

/**
 * Permanently removes or anonymises the authenticated user's Statly account.
 *
 * Users without league history are hard-deleted. Users with league ownership or memberships have
 * their profile and memberships anonymised and deactivated inside one transaction so historical
 * drafts, matchups, and trades keep referential integrity.
 */
export async function deleteAccountForUser(userId: string): Promise<DeleteAccountResult> {
  const prismaOutcome = await prisma.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { userId } });

    const existingUser = await tx.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        _count: {
          select: {
            leagues: true,
            ownedLeagues: true,
          },
        },
      },
    });

    if (!existingUser) {
      return 'not-found' as const;
    }

    const hasLeagueReferences =
      existingUser._count.leagues > 0 || existingUser._count.ownedLeagues > 0;

    if (!hasLeagueReferences) {
      await tx.user.delete({ where: { id: userId } });
      return 'deleted' as const;
    }

    await tx.leagueMember.updateMany({
      where: { userId },
      data: {
        isActive: false,
        status: 'REMOVED',
        leftAt: new Date(),
        teamName: 'Deleted team',
        teamLogoUrl: null,
      },
    });

    await tx.user.update({
      where: { id: userId },
      data: {
        email: `deleted+${userId}@deleted.statly.invalid`,
        displayName: 'Deleted user',
        passwordHash: '',
        timeZone: 'UTC',
      },
    });

    return 'anonymised' as const;
  });

  const isLocalDevAccount = isServerDevelopmentAuthEnabled() && userId === DEVELOPMENT_AUTH_USER_ID;

  let firebaseDeleted = false;
  if (!firebaseAdminIsDisabled() && !isLocalDevAccount) {
    try {
      await adminAuth.deleteUser(userId);
      firebaseDeleted = true;
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (code !== 'auth/user-not-found') {
        throw error;
      }
    }
  }

  return { prismaOutcome, firebaseDeleted };
}
