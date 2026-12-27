import 'server-only';

import { prisma } from '@/lib/prisma';
import { updateNotificationSettings } from '@/server/leagues/notificationSettings';

import { isEmailEnabledForSettings } from './emailPreferences';
import {
  verifyUnsubscribeToken,
  type UnsubscribeTokenPayload,
  type UnsubscribeTopic,
} from './unsubscribeToken';

export type EmailSubscription =
  | { state: 'invalid' }
  | {
      state: 'on' | 'off';
      topic?: UnsubscribeTopic;
      league: { id: string; name: string } | null;
    };

/** A token is for one league, or for every league the coach is in when it names none. */
function findMemberships(payload: UnsubscribeTokenPayload) {
  return prisma.leagueMember.findMany({
    where: {
      userId: payload.userId,
      ...(payload.leagueId ? { leagueId: payload.leagueId } : {}),
      isActive: true,
    },
    select: {
      id: true,
      notificationSettingsJson: true,
      league: { select: { id: true, name: true } },
    },
  });
}

/** What the unsubscribe page shows for a link. Changes nothing. */
export async function readEmailSubscription(token: string): Promise<EmailSubscription> {
  const payload = verifyUnsubscribeToken(token);
  if (!payload) return { state: 'invalid' };
  if (payload.topic === 'tipping') {
    const user = await prisma.user.findUnique({
      where: { id: payload.userId },
      select: { tippingReminders: true },
    });
    return { state: user?.tippingReminders ? 'on' : 'off', topic: 'tipping', league: null };
  }
  const memberships = await findMemberships(payload);
  const isOn = memberships.some((member) =>
    isEmailEnabledForSettings(member.notificationSettingsJson)
  );
  return {
    state: isOn ? 'on' : 'off',
    league: payload.leagueId ? (memberships[0]?.league ?? null) : null,
  };
}

/**
 * Turns off what the link names: tip reminders, or league emails. Returns how many leagues that
 * covered (none for tip reminders), or null for a bad link.
 */
export async function unsubscribeFromEmails(token: string): Promise<number | null> {
  const payload = verifyUnsubscribeToken(token);
  if (!payload) return null;
  if (payload.topic === 'tipping') {
    await prisma.user.updateMany({
      where: { id: payload.userId },
      data: { tippingReminders: false },
    });
    return 0;
  }
  const memberships = await findMemberships(payload);
  await Promise.all(
    memberships.map(({ id }) =>
      updateNotificationSettings(id, (stored) => ({ ...stored, emailNotifications: false }))
    )
  );
  return memberships.length;
}
