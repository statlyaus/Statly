import type { DraftReminderKind } from '@prisma/client';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { isPrismaUniqueViolation } from '@/lib/prismaErrors';
import { isValidTimeZone } from '@/lib/timezone';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { ensureActiveLeagueSeason } from '@/server/leagues/social/socialAccess';
import { writeLeagueSystemMessage } from '@/server/leagues/social/socialSystemEvents';
import { enqueueLeagueEventEmail } from '@/server/notifications/fantasyEmailEvents';
import { sendPushesNow } from '@/server/notifications/pushDispatcher';
import { enqueuePush } from '@/server/notifications/pushOutbox';

/** Activity feed event type of a draft reminder post. */
export const DRAFT_REMINDER_EVENT_TYPE = 'draft.reminder';

const HOUR_MS = 60 * 60 * 1000;
const DAY_BEFORE_WINDOW_MS = 24 * HOUR_MS;
// The scheduler runs hourly, so this reminder lands 1 to 2 hours before the start.
const STARTING_SOON_WINDOW_MS = 2 * HOUR_MS;

/**
 * The reminder due for a draft starting at `startAt`, or null. Only the latest due kind is returned:
 * a draft scheduled under 2 hours out gets the starting-soon reminder and never the day-before one.
 */
export function dueDraftReminderKind(startAt: Date, now: Date): DraftReminderKind | null {
  const remaining = startAt.getTime() - now.getTime();
  if (remaining <= 0) return null;
  if (remaining <= STARTING_SOON_WINDOW_MS) return 'STARTING_SOON';
  if (remaining <= DAY_BEFORE_WINDOW_MS) return 'DAY_BEFORE';
  return null;
}

export function draftReminderContent(
  kind: DraftReminderKind,
  startAt: Date,
  timeZone: string
): string {
  const zone = isValidTimeZone(timeZone) ? timeZone : 'UTC';
  const time = new Intl.DateTimeFormat('en-AU', {
    timeZone: zone,
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(startAt);
  if (kind === 'STARTING_SOON') {
    return `Draft reminder: the draft starts in under 2 hours, at ${time}.`;
  }
  const day = new Intl.DateTimeFormat('en-AU', {
    timeZone: zone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(startAt);
  return `Draft reminder: the draft starts at ${time} on ${day}.`;
}

export interface DraftReminderRun {
  sent: Array<{ leagueId: string; draftId: string; kind: DraftReminderKind }>;
  /** Leagues whose reminder failed; it is retried by the next run while it is still due. */
  failedLeagueIds: string[];
}

/**
 * Tells each coach by email and on their phone, unless they turned draft reminders off. Best effort
 * once the post is saved, like the trade emails: a coach who misses this still has the post.
 */
async function notifyCoaches(input: {
  leagueId: string;
  draftId: string;
  kind: DraftReminderKind;
  startAt: Date;
  content: string;
}): Promise<void> {
  const { leagueId, draftId, kind, startAt } = input;
  try {
    const league = await prisma.league.findUniqueOrThrow({
      where: { id: leagueId },
      select: {
        name: true,
        members: { select: { userId: true, isActive: true, status: true } },
      },
    });
    const userIds = league.members.filter(isActivePrismaMembership).map((member) => member.userId);
    const eventKey = `draft:${draftId}:reminder:${kind}:${startAt.toISOString()}`;
    const title = kind === 'STARTING_SOON' ? 'Your draft starts soon' : 'Your draft is coming up';
    // The post opens with "Draft reminder:", which the title already says here.
    const when = input.content.replace(/^Draft reminder: the/, 'The');
    for (const userId of userIds) {
      await enqueueLeagueEventEmail({
        leagueId,
        userId,
        preferenceKey: 'draftReminder',
        eventKey,
        eventType: 'DRAFT_REMINDER',
        subject: `${title} in ${league.name}`,
        heading: title,
        bodyLines: [
          when,
          'Queue the players you want before then. Auto-pick uses your queue if you miss a turn.',
        ],
        ctaLabel: 'Open the draft',
        ctaPath: `/drafts/${encodeURIComponent(draftId)}`,
      });
    }
    await enqueuePush(prisma, {
      leagueId,
      userIds,
      preferenceKey: 'draftReminder',
      eventKey,
      eventType: 'DRAFT_REMINDER',
      title,
      body: ({ league: name }) => `${name}: ${when.charAt(0).toLowerCase()}${when.slice(1)}`,
      path: `/draft/${encodeURIComponent(draftId)}`,
    });
    await sendPushesNow([eventKey]);
  } catch (error) {
    logger.warn('Draft reminder was posted but not sent to coaches', {
      leagueId,
      draftId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/**
 * Posts every due draft reminder to its league's Activity feed, then tells each coach. The post and
 * its delivery row commit together, and the row's unique key (draft, kind, start time) stops a second
 * post, so a reminder is sent exactly once even when two runs overlap.
 */
export async function sendDueDraftReminders(now = new Date()): Promise<DraftReminderRun> {
  const drafts = await prisma.draft.findMany({
    where: {
      status: 'SCHEDULED',
      remindersEnabled: true,
      league: {
        settings: { startAt: { gt: now, lte: new Date(now.getTime() + DAY_BEFORE_WINDOW_MS) } },
      },
    },
    select: {
      id: true,
      leagueId: true,
      league: { select: { settings: { select: { startAt: true, timeZone: true } } } },
      reminderDeliveries: { select: { kind: true, draftStartAt: true } },
    },
  });

  const run: DraftReminderRun = { sent: [], failedLeagueIds: [] };
  // One draft at a time, so a failure in one league never stops the others.
  for (const draft of drafts) {
    const { startAt, timeZone } = draft.league.settings;
    const kind = startAt ? dueDraftReminderKind(startAt, now) : null;
    if (!startAt || !kind) continue;
    const alreadySent = draft.reminderDeliveries.some(
      (delivery) => delivery.kind === kind && delivery.draftStartAt.getTime() === startAt.getTime()
    );
    if (alreadySent) continue;

    const content = draftReminderContent(kind, startAt, timeZone);
    try {
      const seasonId = await ensureActiveLeagueSeason(draft.leagueId);
      await prisma.$transaction(async (tx) => {
        const message = await writeLeagueSystemMessage(tx, {
          leagueId: draft.leagueId,
          seasonId,
          eventType: DRAFT_REMINDER_EVENT_TYPE,
          relatedEntityId: draft.id,
          content,
          context: { kind, draftStartAt: startAt.toISOString() },
        });
        await tx.draftReminderDelivery.create({
          data: {
            leagueId: draft.leagueId,
            seasonId,
            draftId: draft.id,
            kind,
            draftStartAt: startAt,
            socialMessageId: message.id,
          },
        });
      });
      run.sent.push({ leagueId: draft.leagueId, draftId: draft.id, kind });
      await notifyCoaches({ leagueId: draft.leagueId, draftId: draft.id, kind, startAt, content });
    } catch (error) {
      // Another run committed this reminder first; its post stands and this one rolled back.
      if (isPrismaUniqueViolation(error)) continue;
      run.failedLeagueIds.push(draft.leagueId);
      logger.error('Draft reminder failed for a league', {
        leagueId: draft.leagueId,
        draftId: draft.id,
        kind,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return run;
}
