import { PUBLIC_CONTACT_EMAIL } from '@/lib/publicContact';

/**
 * A chat report on its way to Statly's own moderators. The delivery row hangs off the reporter's
 * account, because every row needs a user, but it is sent to the moderation address, never to them.
 */
export const MODERATION_REPORT_EVENT = 'MODERATION_REPORT';

/** Where reports go: `MODERATION_EMAIL`, or the contact address the legal pages give. */
export function moderationEmailAddress(): string {
  return process.env.MODERATION_EMAIL?.trim() || PUBLIC_CONTACT_EMAIL;
}
