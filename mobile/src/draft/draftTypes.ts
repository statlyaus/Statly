/** What the draft page reads from each route and socket event. Only the fields it uses are listed. */
import type { DraftOrderType } from '@/lib/draftOrder';
import type { DraftPickOwnershipEntry } from '@/lib/draftPickOwnership';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import type { DraftOperationalReadiness } from '@/types/draftReadiness';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';

export type DraftStatus = 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'COMPLETED';

/** The saved clock. The server alone acts on it; the app only counts down to `deadlineAt`. */
export type DraftClock = { revision: number; durationSeconds: number; serverNow: string } & (
  | { status: 'LIVE'; startedAt: string; deadlineAt: string }
  | { status: 'PAUSED'; remainingSeconds: number }
  | { status: 'SCHEDULED' | 'LOBBY' | 'COUNTDOWN' | 'COMPLETED' }
);

export interface DraftedPlayer {
  id: string;
  name: string;
  position: string;
  club: string;
}

export interface DraftBoardPick {
  id: string;
  overall: number;
  round: number;
  slot: number;
  auto: boolean;
  player: DraftedPlayer;
  member: { id: string; displayName: string };
}

/** GET /api/drafts/[id] */
export interface DraftRoomAnswer {
  id: string;
  leagueId: string;
  draftType: DraftOrderType;
  timePerPick: number;
  status: DraftStatus;
  totalPicks: number;
  participants: {
    slot: number;
    member: { id: string; userId: string; displayName: string };
  }[];
  /** Picks traded before the draft. Every other pick belongs to its slot. */
  pickOwnerships: DraftPickOwnershipEntry[];
  /** The owner and co-commissioners, whether or not they pick. */
  managerUserIds: string[];
  draftReadiness: Pick<DraftOperationalReadiness, 'blockers' | 'playerPool'>;
}

/** GET /api/drafts/[id]/picks */
export interface DraftPicksAnswer {
  draftState: {
    currentPick: number;
    status: DraftStatus;
    eventSequence: number;
    clock: DraftClock;
  };
  picks: DraftBoardPick[];
  pagination: { hasMore: boolean };
}

/** POST /api/drafts/[id]/picks */
export interface DraftPickAnswer {
  pick: DraftBoardPick;
  currentPick: number;
  isComplete: boolean;
}

export interface DraftPoolPlayer extends DraftedPlayer {
  stats?: Partial<Record<FantasyCategoryKey, number>>;
  gamesPlayed?: number;
  /** Statly's rating across this league's categories. */
  statlyZScore: number;
}

/** GET /api/drafts/[id]/players */
export interface DraftPlayersAnswer {
  players: DraftPoolPlayer[];
  selectedCategories: FantasyCategoryKey[];
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  statSeason: number;
  pagination: { hasMore: boolean };
  draftReadiness: Pick<DraftOperationalReadiness, 'playerPool'>;
}

export interface DraftQueueItem {
  playerId: string;
  rank: number;
  player: DraftedPlayer;
}

/** GET and PUT /api/drafts/[id]/pre-queue */
export interface DraftQueueAnswer {
  queue: DraftQueueItem[];
}

/** GET /api/leagues/[id]/draft */
export interface LeagueDraftAnswer {
  /** The active season's draft, which an old draft is not. */
  draft: {
    id: string;
    startAt: string | null;
    order: { id: string; teamName: string }[];
  } | null;
  memberCount: number;
  maxTeams: number;
  league: { name: string };
}

/** GET /api/leagues/[id]/settings */
export interface LeagueDraftSettingsAnswer {
  roster: { positionLimits: DraftPositionLimits };
  draft: {
    timeZone: string;
    overnightPauseStartHour?: number | null;
    overnightPauseEndHour?: number | null;
  };
}

interface PickEvent extends DraftBoardPick {
  currentPick: number;
  status: DraftStatus;
  pickStartedAt: string | null;
  pickDeadlineAt: string | null;
  schedulingVersion: number;
  durationSeconds: number;
  serverNow: string;
}

interface LifecycleEvent {
  status: 'LIVE' | 'PAUSED';
  schedulingVersion: number;
  durationSeconds: number;
  serverNow: string;
  pickStartedAt: string | null;
  pickDeadlineAt: string | null;
  pausedRemainingSeconds: number | null;
  /** On a start: how many picks were filled with kept players. */
  keeperPicksCount?: number;
}

/** Socket event `draft:event:v2`: one saved change, numbered without gaps within a draft. */
export type DraftEvent = { draftId: string; sequence: number } & (
  | { event: 'draft:pick-made' | 'draft:auto-pick'; data: { event: PickEvent } }
  | {
      event: 'draft:started' | 'draft:paused' | 'draft:resumed' | 'draft:clock-repaired';
      data: { event: LifecycleEvent };
    }
  /** Applied by loading the board again. */
  | { event: 'draft:completed' | 'draft:lobby-opened' | 'draft:pick-undone'; data: unknown }
);

/** The answer to socket request `draft:join:v2`. */
export type DraftJoinAnswer = { ok: true } | { ok: false; retryable: boolean };
