import type { LeagueMember, LeagueMemberNotificationSettings } from '@/types/leagues';
import { isRecord } from '../leagueTabPanelUtils';

export type TeamNotificationToggleKey =
  'tradePush' | 'waiverPush' | 'draftReminder' | 'lineupReminder' | 'emailNotifications';

const DEFAULT_MEMBER_NOTIFICATION_SETTINGS: LeagueMemberNotificationSettings = {
  tradePush: true,
  waiverPush: true,
  draftReminder: true,
  scoringAlerts: true,
  lineupReminder: true,
  emailNotifications: true,
};

export function getMemberNotificationSettings(
  member?: Pick<LeagueMember, 'notificationSettings'>
): LeagueMemberNotificationSettings {
  return {
    ...DEFAULT_MEMBER_NOTIFICATION_SETTINGS,
    ...member?.notificationSettings,
  };
}

export function toSafeImagePreviewSrc(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
  } catch {
    return null;
  }
  return null;
}

/** The member the API returned, or the optimistic one when the response has none. */
export function mergeMemberResponse(payload: unknown, fallback: LeagueMember): LeagueMember {
  return isRecord(payload) && isRecord(payload.data) && isRecord(payload.data.member)
    ? ({ ...fallback, ...payload.data.member } as LeagueMember)
    : fallback;
}
