import 'server-only';

import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import {
  DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES,
  type SocialNotificationPreferences,
} from '@/types/social';

export const isSettingsObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

/** A member's league switches from `notificationSettingsJson`: each is on until it is turned off. */
export function parseLeagueSwitches(settings: Record<string, unknown>) {
  return {
    tradePush: settings.tradePush !== false,
    waiverPush: settings.waiverPush !== false,
    draftReminder: settings.draftReminder !== false,
    scoringAlerts: settings.scoringAlerts !== false,
  };
}

/** A member's chat switches from `notificationSettingsJson.social`, defaults for anything unset. */
export function parseSocialPreferences(settings: unknown): SocialNotificationPreferences {
  const social =
    isSettingsObject(settings) && isSettingsObject(settings.social) ? settings.social : {};
  return Object.fromEntries(
    Object.entries(DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES).map(([key, fallback]) => [
      key,
      typeof social[key] === 'boolean' ? social[key] : fallback,
    ])
  ) as SocialNotificationPreferences;
}

/**
 * Changes a member's stored notification settings from what they are now. The row is locked first:
 * an email unsubscribe and a settings save write the same JSON, and neither may undo the other.
 */
export async function updateNotificationSettings(
  memberId: string,
  change: (stored: Prisma.JsonObject) => Prisma.InputJsonObject
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "LeagueMember" WHERE "id" = ${memberId} FOR UPDATE`;
    const member = await tx.leagueMember.findUniqueOrThrow({
      where: { id: memberId },
      select: { notificationSettingsJson: true },
    });
    const stored = member.notificationSettingsJson;
    await tx.leagueMember.update({
      where: { id: memberId },
      data: {
        notificationSettingsJson: change(isSettingsObject(stored) ? stored : {}),
      },
    });
  });
}
