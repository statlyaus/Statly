import { isPlaceholderEmail } from '@/lib/externalUserEmail';
import { adminAuth, firebaseAdminIsDisabled } from '@/lib/firebaseAdmin';

export const UNVERIFIED_ADDRESS = 'Email address is not verified';

export type EmailRecipient = { email: string } | { skipReason: string };

/**
 * Looks up where to email each user. Firebase Authentication owns the address: `User.email` only
 * ever holds a placeholder. Every id gets an answer, either an address or the reason not to send.
 *
 * Unverified addresses are not emailed: anyone can sign up with somebody else's address, and these
 * emails name the league and its teams. Test bots have no Firebase account, so they are skipped.
 *
 * Throws when Firebase cannot be reached, so the caller can try again later. Firebase accepts at
 * most 100 ids per lookup.
 */
export async function resolveEmailRecipients(
  userIds: readonly string[]
): Promise<Map<string, EmailRecipient>> {
  const uids = [...new Set(userIds)];
  if (uids.length === 0) return new Map();
  if (firebaseAdminIsDisabled()) {
    return new Map(uids.map((uid) => [uid, { skipReason: 'Firebase Admin is disabled' }]));
  }

  const { users } = await adminAuth.getUsers(uids.map((uid) => ({ uid })));
  const accounts = new Map(users.map((user) => [user.uid, user]));

  return new Map(
    uids.map((uid): [string, EmailRecipient] => {
      const account = accounts.get(uid);
      if (!account) return [uid, { skipReason: 'No Firebase account' }];
      if (account.disabled) return [uid, { skipReason: 'Firebase account is disabled' }];
      if (!account.email) return [uid, { skipReason: 'Firebase account has no email address' }];
      if (isPlaceholderEmail(account.email)) return [uid, { skipReason: 'Placeholder address' }];
      if (!account.emailVerified) return [uid, { skipReason: UNVERIFIED_ADDRESS }];
      return [uid, { email: account.email }];
    })
  );
}
