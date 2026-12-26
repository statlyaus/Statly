import type { AutoFillSpot } from '@/lib/leagues/lineupAutoFill';
import type { TeamSymbolFraming } from '@/lib/teamSymbol';

export type LineupSlot = AutoFillSpot['slot'];

export type RoundLockState = 'OPEN' | 'LOCKED' | 'PUBLISHED_PENDING' | 'NO_MATCHUP';

export interface LineupPlayer {
  playerId: string;
  slot: LineupSlot;
  slotIndex: number;
  /** When this player's own game started. Set only in a saved lineup. */
  lockedAt: string | null;
}

export interface SquadPlayer {
  playerId: string;
  name: string;
  position: string | null;
  club: string;
  gameStartsAt: string | null;
  opponent: string | null;
  isHome: boolean | null;
  bye: boolean;
  injury: { label: string; blocksSelection: boolean } | null;
}

export interface LineupTeam {
  memberId: string;
  teamName: string;
  logoUrl: string | null;
  logoFraming?: TeamSymbolFraming;
  record: { wins: number; losses: number; draws: number } | null;
  rank: number | null;
}

export interface LineupRound {
  round: number;
  status: 'SCHEDULED' | 'NO_MATCHUP' | 'PENDING' | 'LOCKED' | 'FINAL';
  startsAt: string | null;
  lockState: RoundLockState;
}

export interface PlayerStats {
  columns: {
    key: string;
    label: string;
    shortLabel: string;
    direction: 'HIGH_WINS' | 'LOW_WINS';
  }[];
  /** Season averages per game. */
  playersById: Record<
    string,
    { gamesPlayed: number; values: Partial<Record<string, number | null>> }
  >;
}

/** GET /api/leagues/[id]/lineups/[round | next | current] */
export interface LineupAnswer {
  requestedRound: number;
  savedRound: number | null;
  carriedFromRound: number | null;
  /** Set when no lineup is saved: where the one in `players` came from. */
  defaultSource: 'CARRIED' | 'AUTO' | null;
  players: LineupPlayer[];
  autosubs: {
    id: string;
    outgoingPlayerName: string | null;
    replacementPlayerName: string | null;
  }[];
  rosterPlayers: SquadPlayer[];
  /** Locked in this round's lineup, then left the squad. They keep that spot and are never on the bench. */
  departedPlayers: SquadPlayer[];
  opponentTeam: LineupTeam | null;
  rounds: LineupRound[];
  playerStats: PlayerStats | null;
  lineupSlots: { FWD: number; DEF: number; MID: number; RUC: number; UTIL: number };
  interchangeSlots: number;
  lockPolicy: string;
  setupRequired: boolean;
  context: {
    startsAt: string | null;
    lockAt: string | null;
    /** A `RoundLockState`, or `TIMING_UNAVAILABLE`. */
    lockState: string | null;
  } | null;
}

/** PATCH /api/leagues/[id]/lineups/[round] answers with the lineup it stored. */
export interface SavedLineupAnswer {
  players: { playerId: string; slot: string; slotIndex: number; lockedAt: string | null }[];
}
