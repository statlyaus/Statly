/**
 * The User row behind an account's own writes. Every tipping save and the display name save lock it
 * first, so an account deletion waits for them or is waited for, and nothing is written back onto a
 * deleted account.
 */
import type { Prisma } from '@prisma/client';

import { buildExternalUserEmail, isDeletedAccountEmail } from '@/lib/externalUserEmail';

export const ACCOUNT_DELETED = {
  ok: false,
  code: 'account-deleted',
  message: 'This account has been deleted.',
} as const;

export interface AccountRow {
  readonly displayName: string;
  /** Deleted, with its row kept for its leagues. */
  readonly deleted: boolean;
}

/**
 * Locks the account's row until the transaction ends and returns it as it is then, or null with no
 * row. The lock is the kind that lets another account's deletion pass this one a comp or a league:
 * such a deletion may already hold a reference to this row while it waits for another lock.
 */
export async function lockAccountRow(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<AccountRow | null> {
  const [account] = await tx.$queryRaw<{ displayName: string; email: string }[]>`
    SELECT "displayName", "email" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`;
  return account
    ? { displayName: account.displayName, deleted: isDeletedAccountEmail(account.email) }
    : null;
}

/**
 * Makes the account's row if it has none, and locks it. False when the account has been deleted,
 * also while this waited, and then nothing may be written for it.
 */
export async function ensureAccountRow(
  tx: Prisma.TransactionClient,
  userId: string,
  displayName: string
): Promise<boolean> {
  await tx.user.upsert({
    where: { id: userId },
    update: {},
    create: {
      id: userId,
      email: buildExternalUserEmail(userId),
      passwordHash: 'firebase-auth',
      displayName,
      timeZone: 'Australia/Melbourne',
    },
  });
  const account = await lockAccountRow(tx, userId);
  return account !== null && !account.deleted;
}
