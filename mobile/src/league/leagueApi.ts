import type { CreateLeagueRequest } from '@/types/leagues';

import { api } from '~/api/client';

import type { CreatedLeague, JoinedLeague } from './leagueTypes';

export const createLeague = (input: CreateLeagueRequest) =>
  api<CreatedLeague>('/api/leagues', { method: 'POST', body: input });

export const joinLeague = (code: string, teamName: string | undefined) =>
  api<JoinedLeague>('/api/leagues/join', { method: 'POST', body: { code, teamName } });
