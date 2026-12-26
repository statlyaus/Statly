import type { CreateLeagueRequest } from '@/types/leagues';

import { api } from '~/api/client';

import type { CreatedLeague, InvitePreview, JoinedLeague } from './leagueTypes';

export const createLeague = (input: CreateLeagueRequest) =>
  api<CreatedLeague>('/api/leagues', { method: 'POST', body: input });

export const fetchInvite = (code: string, signal: AbortSignal) =>
  api<InvitePreview>(`/api/leagues/invite/${code}`, { signal });

export const joinLeague = (code: string, teamName?: string, migrationSlotId?: string) =>
  api<JoinedLeague>('/api/leagues/join', {
    method: 'POST',
    body: { code, teamName, migrationSlotId },
  });
