import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { deletedAccountEmail } from '@/lib/externalUserEmail';
import { adminAuth, firebaseAdminIsDisabled } from '@/lib/firebaseAdmin';
import { DEVELOPMENT_AUTH_USER_ID, isServerDevelopmentAuthEnabled } from '@/lib/devAuth';
import { announceFixtureWithdrawn } from '@/server/leagues/memberActivity';
import { removeDeletedAccountFromLeague } from '@/server/leagues/memberCommands';
import { lockCompsOf } from '@/server/tipping/compCommands';
import { removeGauntletPlayer } from '@/server/tipping/gauntletResult';

export type DeleteAccountResult =
  | {
      prismaOutcome: 'deleted' | 'anonymised' | 'not-found';
      firebaseDeleted: boolean;
      /** The Statly data is gone but Firebase refused to remove the sign-in. A retry finishes it. */
      signInRemains?: true;
    }
  /** Refused, with nothing changed: a league's draft is under way. `message` names the league. */
  | { prismaOutcome: 'draft-running'; message: string; firebaseDeleted: false };

type Tx = Prisma.TransactionClient;

interface PrismaDeletion {
  outcome: 'deleted' | 'anonymised' | 'not-found';
  withdrawnFixtures: Parameters<typeof announceFixtureWithdrawn>[0][];
}

/** Rolls the deletion transaction back when a league refuses it. */
class DraftRunningError extends Error {}

/**
 * Takes a deleted account out of tipping: each comp it owns passes to the tipster who joined
 * next (or is deleted when nobody else is in it), then its memberships, tips (usual and per comp), Joker rounds and Gauntlet picks go. An anonymised account keeps its User row, so
 * picks left behind would keep a deleted player in the Gauntlet. Every comp it is in is locked first,
 * the lock leaving takes, so an heir is still in the comp and this account cannot become one meanwhile.
 * The locks go comps, then the owner lock, then the Gauntlet result, then this User row.
 */
async function removeTippingData(tx: Tx, userId: string) {
  await lockCompsOf(tx, userId);
  const owned = await tx.tippingComp.findMany({ where: { ownerId: userId }, select: { id: true } });
  for (const comp of owned) {
    const heir = await tx.tippingCompMember.findFirst({
      where: { compId: comp.id, userId: { not: userId } },
      orderBy: [{ joinedAt: 'asc' }, { userId: 'asc' }],
      select: { userId: true },
    });
    if (heir) {
      await tx.tippingComp.update({ where: { id: comp.id }, data: { ownerId: heir.userId } });
    } else {
      await tx.tippingComp.delete({ where: { id: comp.id } });
    }
  }
  // First, because it locks the User row, as every tipping save does before it writes (accountRow.ts):
  // one under way lands before the deletes below, and a later one finds the account deleted.
  await removeGauntletPlayer(tx, userId);
  await tx.tippingCompMember.deleteMany({ where: { userId } });
  await tx.tip.deleteMany({ where: { userId } });
  await tx.tippingCompTip.deleteMany({ where: { userId } });
  await tx.tippingJokerRound.deleteMany({ where: { userId } });
}

/**
 * The Prisma half of the deletion, in one transaction. Each league the account is active in or owns
 * goes through removeDeletedAccountFromLeague first; a league whose draft is under way throws
 * DraftRunningError, which rolls back everything, sessions and tipping included. Returns the leagues
 * whose published fixture was withdrawn, for the caller to announce once this has committed.
 */
async function deleteFromPrisma(userId: string): Promise<PrismaDeletion> {
  return prisma.$transaction(async (tx) => {
    await tx.session.deleteMany({ where: { userId } });
    // Neither table has a foreign key to User, so both go here, with or without a User row. Blocks go
    // both ways.
    await tx.socialBlock.deleteMany({
      where: { OR: [{ blockerUserId: userId }, { blockedUserId: userId }] },
    });
    await tx.pushDevice.deleteMany({ where: { userId } });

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
      return { outcome: 'not-found', withdrawnFixtures: [] };
    }

    // Sorted, so two deletions lock shared leagues in the same order.
    const leagues = await tx.league.findMany({
      where: { OR: [{ ownerId: userId }, { members: { some: { userId, isActive: true } } }] },
      orderBy: { id: 'asc' },
      select: { id: true },
    });
    const withdrawnFixtures: PrismaDeletion['withdrawnFixtures'] = [];
    for (const league of leagues) {
      const removed = await removeDeletedAccountFromLeague(tx, { leagueId: league.id, userId });
      if (!removed.ok) throw new DraftRunningError(removed.message);
      const { fixtureWithdrawn } = removed.data;
      if (fixtureWithdrawn) withdrawnFixtures.push({ leagueId: league.id, ...fixtureWithdrawn });
    }

    await removeTippingData(tx, userId);

    const hasLeagueReferences =
      existingUser._count.leagues > 0 || existingUser._count.ownedLeagues > 0;

    if (!hasLeagueReferences) {
      await tx.user.delete({ where: { id: userId } });
      return { outcome: 'deleted', withdrawnFixtures };
    }

    // An imported team keeps the coach's nickname after it is claimed, and the invite page shows it.
    await tx.leagueMigrationSlot.updateMany({
      where: { claimedByMember: { userId } },
      data: { teamName: 'Deleted team', placeholderCoach: null },
    });

    // Active memberships were ended above; this anonymises every team the account ever had.
    await tx.leagueMember.updateMany({
      where: { userId },
      data: { isActive: false, status: 'REMOVED', teamName: 'Deleted team', teamLogoUrl: null },
    });

    await tx.user.update({
      where: { id: userId },
      data: {
        email: deletedAccountEmail(userId),
        displayName: 'Deleted user',
        passwordHash: '',
        timeZone: 'UTC',
        tippingReminders: false,
      },
    });

    return { outcome: 'anonymised', withdrawnFixtures };
  });
}

/**
 * Permanently removes or anonymises the authenticated user's Statly account.
 *
 * Users without league history are hard-deleted. Users with league ownership or memberships have
 * their profile and memberships anonymised and deactivated inside one transaction so historical
 * drafts, matchups, and trades keep referential integrity. While any of their leagues has a draft
 * under way the deletion is refused and nothing changes, Firebase included. A league whose published
 * fixture was withdrawn is told in its Activity; a failed post never fails the deletion.
 */
export async function deleteAccountForUser(userId: string): Promise<DeleteAccountResult> {
  let deletion: PrismaDeletion;
  try {
    deletion = await deleteFromPrisma(userId);
  } catch (error) {
    if (error instanceof DraftRunningError) {
      return { prismaOutcome: 'draft-running', message: error.message, firebaseDeleted: false };
    }
    throw error;
  }
  const { outcome: prismaOutcome, withdrawnFixtures } = deletion;
  // Before the sign-in is removed: a retry after Firebase fails finds no membership left to report.
  await Promise.all(withdrawnFixtures.map(announceFixtureWithdrawn));

  const isLocalDevAccount = isServerDevelopmentAuthEnabled() && userId === DEVELOPMENT_AUTH_USER_ID;

  let firebaseDeleted = false;
  if (!firebaseAdminIsDisabled() && !isLocalDevAccount) {
    try {
      await adminAuth.deleteUser(userId);
      firebaseDeleted = true;
    } catch (error) {
      const code = (error as { code?: unknown } | null)?.code;
      if (code !== 'auth/user-not-found') {
        console.error('Account data removed, but the sign-in was not', error);
        return { prismaOutcome, firebaseDeleted: false, signInRemains: true };
      }
    }
  }

  return { prismaOutcome, firebaseDeleted };
}
