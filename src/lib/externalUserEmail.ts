import { createHash } from 'crypto';

const PLACEHOLDER_EMAIL_DOMAIN = '@statly.local';

/**
 * The placeholder email stored on a lazily created Prisma `User` whose identity is a Firebase UID.
 * Kept free of `firebase-admin` imports so services that only need the email (such as fantasy
 * basketball) don't initialize Firebase Admin.
 */
export function buildExternalUserEmail(userId: string): string {
  const digest = createHash('sha256').update(userId).digest('hex').slice(0, 20);
  return `firebase_${digest}${PLACEHOLDER_EMAIL_DOMAIN}`;
}

const DELETED_EMAIL_DOMAIN = '@deleted.statly.invalid';

/** The address a deleted account is left with when its row has to stay for its leagues. */
export function deletedAccountEmail(userId: string): string {
  return `deleted+${userId}${DELETED_EMAIL_DOMAIN}`;
}

export function isDeletedAccountEmail(email: string): boolean {
  return email.endsWith(DELETED_EMAIL_DOMAIN);
}

/** Whether an address is one of Statly's stand-ins, which no mail server accepts. */
export function isPlaceholderEmail(email: string): boolean {
  return email.trim().toLowerCase().endsWith(PLACEHOLDER_EMAIL_DOMAIN);
}
