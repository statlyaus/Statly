import type { LeagueLineupSlot, LineupSlotSettings } from '@/server/leagues/scoringTypes';

export const DEFAULT_LINEUP_BUILDER_SLOTS: LineupSlotSettings = {
  FWD: 5,
  DEF: 5,
  MID: 5,
  RUC: 1,
  UTIL: 3,
};

export interface LineupRosterPlayer {
  playerId: string;
  name: string;
  position: string | null;
  club: string | null;
}

export interface LineupAssignment {
  playerId: string;
  slot: LeagueLineupSlot;
  slotIndex: number;
  lockedAt?: string | null;
}

export interface LineupFieldSpot {
  id: string;
  slot: LeagueLineupSlot;
  slotIndex: number;
  label: string;
}
