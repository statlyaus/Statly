export type WaiverClaimStatus = 'PENDING' | 'SUCCESSFUL' | 'FAILED' | 'CANCELLED';

export interface WaiverClaim {
  id: string;
  playerId: string;
  dropPlayerId?: string;
  priority: number;
  status: string;
  createdAt: string;
  processedAt?: string;
  /** When it is decided. Left out when no day can be promised. */
  settlesAt?: string;
  /** Only in a league with a waiver budget. */
  bidAmount?: number;
}

export interface WaiverPlayer {
  id: string;
  name: string;
  team?: string;
  position?: string;
}

/** A claim the league can see, once decided. */
export interface WaiverResult {
  id: string;
  /** `waiver-successful` or `waiver-failed`. */
  type: string;
  teamId?: string;
  playerId?: string;
  dropPlayerId?: string;
  bidAmount?: number;
  /** Matches one of `claims` when it is yours. */
  claimId?: string;
  reason?: string;
  timestamp: string;
}

/** GET /api/leagues/[id]/waivers?playersLimit=0 */
export interface WaiversSnapshot {
  /** Yours, newest first. */
  claims: WaiverClaim[];
  /** Null when you have no team in the league. `id` is your member id. */
  roster: { id: string; playerIds: string[] } | null;
  activity: WaiverResult[];
  remainingFAAB?: number;
  waiverPriority?: number;
  initialSettings: {
    waiverSettings: { system?: string; faabBudget?: number; minimumBid?: number };
  };
  /** Names for every player id above. */
  playersIndex: Record<string, WaiverPlayer>;
  closedReason?: string;
}

/** POST /api/leagues/[id]/waivers/submit */
export interface SubmittedClaim {
  id: string;
  playerId: string;
  bidAmount?: number;
  settlesAt?: string;
}

/** GET /api/leagues/[id]/members answers a list of these. */
export interface WaiverTeam {
  id: string;
  teamName: string;
}
