/**
 * The email that reminds somebody to tip before a round starts. It is off until they turn it on,
 * goes out at most once a round, and only while they have a match left to tip.
 */
import { firebaseAdminIsDisabled } from '@/lib/firebaseAdmin';
import { formatLeagueDayAndTime } from '@/lib/leagueTime';
import { prisma } from '@/lib/prisma';
import { STATLY_TIPPING_ORIGIN } from '@/lib/statlyOrigins';
import { ensureAccountRow } from '@/server/account/accountRow';
import {
  buildUnsubscribePageUrl,
  enqueueEmailNotification,
} from '@/server/notifications/emailDispatcher';
import { resolveEmailRecipients, UNVERIFIED_ADDRESS } from '@/server/notifications/emailRecipients';

import { eventKeyFor, TIP_REMINDER_EVENT, untippedCounts, upcomingRound } from './tipReminderRound';

/** A day out, so the email arrives at the time of day the match starts and never overnight. */
const REMINDER_WINDOW_MS = 24 * 3_600_000;
/** Closer than this, the email could land after the first match has locked. */
const MIN_NOTICE_MS = 2 * 3_600_000;

/**
 * Queues the reminder for a round that starts within a day. Safe to run every hour: the event key
 * holds one email per person per round. The email schedule sends it within minutes.
 */
export async function queueDueTipReminders(now = new Date()): Promise<{ queued: number }> {
  const upcoming = await upcomingRound(now, prisma);
  if (!upcoming) return { queued: 0 };
  const notice = upcoming.startsAt.getTime() - now.getTime();
  if (notice > REMINDER_WINDOW_MS || notice < MIN_NOTICE_MS) return { queued: 0 };
  const eventKey = eventKeyFor(upcoming);
  const people = await prisma.user.findMany({
    where: {
      tippingReminders: true,
      notificationDeliveries: { none: { eventKey, channel: 'EMAIL' } },
    },
    select: { id: true },
  });
  if (people.length === 0) return { queued: 0 };

  const left = await untippedCounts(
    prisma,
    upcoming,
    people.map((person) => person.id)
  );
  const starts = formatLeagueDayAndTime(upcoming.startsAt, 'Australia/Melbourne');
  let queued = 0;
  for (const [userId, matches] of left) {
    if (matches === 0) continue;
    const count = matches === 1 ? '1 match' : `${matches} matches`;
    await enqueueEmailNotification(prisma, {
      userId,
      eventKey,
      eventType: TIP_REMINDER_EVENT,
      brand: 'Statly Tipping',
      subject: `${upcoming.name}: you have ${count} left to tip`,
      heading: `You have ${count} left to tip`,
      bodyLines: [
        `The first match of ${upcoming.name} starts on ${starts}.`,
        'Each match locks when it starts.',
      ],
      ctaLabel: 'Enter your tips',
      ctaUrl: `${STATLY_TIPPING_ORIGIN}/tipping/play?season=${upcoming.season}&round=${upcoming.round}`,
      unsubscribeUrl: buildUnsubscribePageUrl({
        baseUrl: STATLY_TIPPING_ORIGIN,
        userId,
        topic: 'tipping',
        nowMs: now.getTime(),
      }),
      unsubscribeLabel: 'Turn off tip reminders',
    });
    queued += 1;
  }
  return { queued };
}

export async function tipRemindersOn(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { tippingReminders: true },
  });
  return user?.tippingReminders ?? false;
}

export type TipReminderCode = 'email-unverified' | 'no-email' | 'account-deleted';

/**
 * Turns the account's tip reminders on or off. They cannot go on for an address we would not email,
 * or the switch would say on and nothing would ever arrive.
 */
export async function setTipReminders(
  userId: string,
  enabled: boolean
): Promise<
  { ok: true; data: { enabled: boolean } } | { ok: false; code: TipReminderCode; message: string }
> {
  // Local sign-in has no Firebase account to look up.
  if (enabled && !firebaseAdminIsDisabled()) {
    const recipient = (await resolveEmailRecipients([userId])).get(userId);
    if (!recipient || 'skipReason' in recipient) {
      return recipient?.skipReason === UNVERIFIED_ADDRESS
        ? {
            ok: false,
            code: 'email-unverified',
            message: 'Verify your email address in your account first, then turn reminders on.',
          }
        : { ok: false, code: 'no-email', message: 'Your account has no address we can email.' };
    }
  }
  const saved = await prisma.$transaction(async (tx) => {
    if (!(await ensureAccountRow(tx, userId, 'Tipster'))) return false;
    await tx.user.update({ where: { id: userId }, data: { tippingReminders: enabled } });
    return true;
  });
  return saved
    ? { ok: true, data: { enabled } }
    : { ok: false, code: 'account-deleted', message: 'This account has been deleted.' };
}
