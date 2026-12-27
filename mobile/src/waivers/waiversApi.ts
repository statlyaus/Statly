import { api } from '~/api/client';

import type { SubmittedClaim, WaiversSnapshot, WaiverTeam } from './waiversTypes';

const league = (leagueId: string) => `/api/leagues/${encodeURIComponent(leagueId)}`;

export const waiverKeys = {
  snapshot: (leagueId: string) => ['waivers', leagueId, 'snapshot'] as const,
  teams: (leagueId: string) => ['waivers', leagueId, 'teams'] as const,
};

/** Claims, balance, roster and results. The free agents are the players tab's job. */
export function fetchWaivers(leagueId: string, signal: AbortSignal) {
  return api<WaiversSnapshot>(`${league(leagueId)}/waivers?playersLimit=0&activityLimit=30`, {
    signal,
  });
}

export function fetchWaiverTeams(leagueId: string, signal: AbortSignal) {
  return api<WaiverTeam[]>(`${league(leagueId)}/members`, { signal });
}

export interface ClaimInput {
  teamId: string;
  playerId: string;
  dropPlayerId?: string;
  /** Where it sits among your own claims, 1 first. */
  priority: number;
  bidAmount?: number;
}

export function submitClaim(leagueId: string, input: ClaimInput) {
  return api<SubmittedClaim>(`${league(leagueId)}/waivers/submit`, { method: 'POST', body: input });
}

export function cancelClaim(leagueId: string, claimId: string) {
  return api<{ ok: true }>(`${league(leagueId)}/waivers/cancel`, {
    method: 'POST',
    body: { claimId },
  });
}
