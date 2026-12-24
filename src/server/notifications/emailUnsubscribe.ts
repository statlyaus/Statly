import 'server-only';

import { prisma } from '@/lib/prisma';

import { isEmailEnabledForSettings } from './emailPreferences';
import { verifyUnsubscribeToken, type UnsubscribeTokenPayload } from './unsubscribeToken';

export type EmailSubscription =
  { state: 'invalid' } | { state: 'on' | 'off'; league: { id: string; name: string } | null };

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
  const memberships = await findMemberships(payload);
  const isOn = memberships.some((member) =>
    isEmailEnabledForSettings(member.notificationSettingsJson)
  );
  return {
    state: isOn ? 'on' : 'off',
    league: payload.leagueId ? (memberships[0]?.league ?? null) : null,
  };
}

/** Turns league emails off. Returns how many leagues that covered, or null for a bad link. */
export async function unsubscribeFromLeagueEmails(token: string): Promise<number | null> {
  const payload = verifyUnsubscribeToken(token);
  if (!payload) return null;
  const memberships = await findMemberships(payload);
  await Promise.all(
    memberships.map(({ id, notificationSettingsJson: stored }) =>
      prisma.leagueMember.update({
        where: { id },
        data: {
          notificationSettingsJson: {
            ...(stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}),
            emailNotifications: false,
          },
        },
      })
    )
  );
  return memberships.length;
}
