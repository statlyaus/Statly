// Unified Draft Types - Single source of truth for all draft data
import type { DraftPickOwnershipEntry } from '@/lib/draftPickOwnership';
import type { DraftOperationalReadiness } from './draftReadiness';
import type { FantasyCategoryKey } from './fantasyCategories';

export type DraftStatus =
  'SCHEDULED' | 'LOBBY' | 'COUNTDOWN' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
export type DraftDirection = 'FORWARD' | 'REVERSE';
export type DraftType = 'SNAKE' | 'LINEAR';
export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected' | 'reconnecting';

export interface DraftPlayerSeasonSummary {
  season: number;
  club?: string;
  gamesPlayed: number;
  timeOnGroundPct?: number;
  stats: Partial<import('@/types/fantasyCategories').PlayerStats>;
  seasonTotals: Partial<import('@/types/fantasyCategories').PlayerStats>;
  statlyZScore: number;
  statlyZBreakdown: Array<{ category: FantasyCategoryKey; value: number; zScore: number }>;
  statlyZMissingCategories: FantasyCategoryKey[];
}

/** Who has a player in the league being researched, once its draft is over. */
export interface ResearchLeagueStatus {
  kind: 'yours' | 'owned' | 'waivers' | 'free_agent';
  /** Such as "Owned by Bay 13 Bruisers". */
  label: string;
  /** Null while the league takes no adds, claims or trades from this coach. */
  action: { label: string; href: string } | null;
}

// Core draft entities
export interface DraftPlayer {
  id: string;
  name: string;
  position: string;
  previousPosition?: string | null;
  club: string;
  seasonClub?: string;
  fantasyPoints?: number;
  avgPoints?: number;
  averagePoints?: number;
  tier?: number;
  adp?: number; // Average Draft Position
  adpDraftCount?: number;
  rosteredPct?: number;
  byeRounds?: number[];
  timeOnGroundPct?: number;
  injuryStatus?: 'healthy' | 'questionable' | 'injured' | 'out';
  injuryDetail?: string;
  injuryReturn?: string;
  isAvailable: boolean;
  draftedBy?: string;
  pickNumber?: number;
  stats?: Partial<import('@/types/fantasyCategories').PlayerStats>;
  seasonTotals?: Partial<import('@/types/fantasyCategories').PlayerStats>;
  statsTotal?: Partial<import('@/types/fantasyCategories').PlayerStats>;
  gamesPlayed?: number;
  statsSeason?: number;
  availableStatSeasons?: number[];
  recentSeasons?: DraftPlayerSeasonSummary[];
  statlyZScore?: number;
  statlyZBreakdown?: Array<{ category: FantasyCategoryKey; value: number; zScore: number }>;
  statlyZMissingCategories?: FantasyCategoryKey[];
  /** League research after the draft only; the draft room never sends it. */
  leagueStatus?: ResearchLeagueStatus;
}

export interface DraftParticipant {
  id: string;
  userId: string;
  displayName: string;
  teamName?: string;
  draftOrder: number;
  isOnline: boolean;
  lastSeen: Date;
  isCurrentTurn: boolean;
  timeRemaining?: number;
  queue?: string[]; // Player IDs in priority order
  autoPickSettings?: {
    enabled: boolean;
    strategy: 'BALANCED' | 'AGGRESSIVE' | 'CONSERVATIVE';
    priorityPositions: string[];
  };
  connectionHealth?: {
    lastPing: Date;
    missedPings: number;
    connectionQuality: 'EXCELLENT' | 'GOOD' | 'POOR' | 'UNSTABLE';
  };
}

export interface DraftPick {
  id: string;
  overall: number;
  round: number;
  slot: number;
  player: DraftPlayer;
  member: {
    id: string;
    userId: string;
    displayName: string;
    teamName: string;
  };
  auto: boolean;
  isKeeper?: boolean;
  madeAt: Date;
  timeToMake?: number; // Seconds taken to make pick
}

export interface DraftSettings {
  name: string;
  leagueId: string;
  leagueSize: number;
  draftType: DraftType;
  timePerPick: number;
  timeZone: string;
  overnightPauseStartHour?: number | null;
  overnightPauseEndHour?: number | null;
  enableReminders: boolean;
  allowTrades: boolean;
  pauseOnDisconnect: boolean;
  maxPauseDuration: number;
}

export interface DraftState {
  id: string;
  leagueId: string;
  name: string;
  status: DraftStatus;
  currentPick: number;
  totalPicks: number;
  round: number;
  direction: DraftDirection;
  pickDeadlineAt?: Date | null;
  participants: DraftParticipant[];
  /**
   * League owner and co-commissioners: see start, pause and resume, whether in the draft order or
   * not. The server enforces it.
   */
  managerUserIds?: string[];
  /** Per-round pre-draft pick swaps; absent entries belong to the slot holder in `participants`. */
  pickOwnerships?: DraftPickOwnershipEntry[];
  picks: DraftPick[];
  availablePlayers: DraftPlayer[];
  draftReadiness?: DraftOperationalReadiness | null;
  settings: DraftSettings;
  createdAt: Date;
  updatedAt: Date;
  lastActivity: Date;
  scheduledStart?: Date;
  startedAt?: Date;
  completedAt?: Date;
  pausedAt?: Date;
  pausedBy?: string;
}
