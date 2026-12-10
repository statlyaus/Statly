// Unified Draft Types - Single source of truth for all draft data
import type { DraftOperationalReadiness } from './draftReadiness';
import type { FantasyCategoryKey } from './fantasyCategories';

export type DraftStatus =
  'SCHEDULED' | 'LOBBY' | 'COUNTDOWN' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'CANCELLED';
export type DraftDirection = 'FORWARD' | 'REVERSE';
export type DraftType = 'SNAKE' | 'LINEAR';
export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected' | 'reconnecting';

// Core draft entities
export interface DraftPlayer {
  id: string;
  name: string;
  position: string;
  club: string;
  fantasyPoints?: number;
  avgPoints?: number;
  averagePoints?: number;
  tier?: number;
  adp?: number; // Average Draft Position
  injuryStatus?: 'healthy' | 'questionable' | 'injured' | 'out';
  isAvailable: boolean;
  draftedBy?: string;
  pickNumber?: number;
  stats?: Partial<import('@/types/fantasyCategories').PlayerStats>;
  statsTotal?: Partial<import('@/types/fantasyCategories').PlayerStats>;
  gamesPlayed?: number;
  statsSeason?: number;
  availableStatSeasons?: number[];
  statlyZScore?: number;
  statlyZBreakdown?: Array<{ category: FantasyCategoryKey; value: number; zScore: number }>;
  statlyZMissingCategories?: FantasyCategoryKey[];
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
  enableReminders: boolean;
  totalRounds: number;
  rosterSize: number;
  startingLineup: Record<string, number>;
  benchSize: number;
  allowTrades: boolean;
  autoPickEnabled: boolean;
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
