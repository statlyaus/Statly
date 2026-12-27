import type { SocialNotificationPreferences } from '@/types/social';

import { api } from '~/api/client';

import type { LeagueMembers, SavedDisplayName, SavedMember } from './accountTypes';
import type { LeagueSwitches } from './notificationModel';

const league = (leagueId: string) => `/api/leagues/${encodeURIComponent(leagueId)}`;

export const saveDisplayName = (displayName: string) =>
  api<SavedDisplayName>('/api/account', { method: 'PATCH', body: { displayName } });

export const deleteAccount = () => api<{ ok: true }>('/api/account', { method: 'DELETE' });

export const saveTeamName = (leagueId: string, teamName: string) =>
  api<SavedMember>(`${league(leagueId)}/members/me`, { method: 'PATCH', body: { teamName } });

export const loadLeagueMembers = (leagueId: string, signal?: AbortSignal) =>
  api<LeagueMembers>(league(leagueId), { signal });

/** The route turns a switch it is not sent back on, so all of them go every time. */
export const saveLeagueSwitches = (leagueId: string, notificationSettings: LeagueSwitches) =>
  api<SavedMember>(`${league(leagueId)}/members/me`, {
    method: 'PATCH',
    body: { notificationSettings },
  });

/** PATCH /api/leagues/[id]/social/preferences */
export const saveSocialSwitches = (leagueId: string, social: SocialNotificationPreferences) =>
  api<SocialNotificationPreferences>(`${league(leagueId)}/social/preferences`, {
    method: 'PATCH',
    body: social,
  });
