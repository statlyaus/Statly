import type { DraftDirection, DraftStatus } from '@prisma/client';
import type { DraftPickOwnershipEntry } from '@/lib/draftPickOwnership';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

export type DraftTypeValue = 'SNAKE' | 'LINEAR';

export interface DraftParticipantSnapshot {
  memberId: string;
  userId: string;
  slot: number;
  displayName: string;
  role: string;
}

export interface DraftSettingsSnapshot {
  rosterSize: number;
  benchSize: number;
  pickSeconds: number;
  timeZone?: string;
  overnightPauseStartHour?: number | null;
  overnightPauseEndHour?: number | null;
  keeperCount?: number;
  selectedCategories: string[];
  /** The league's HIGH_WINS or LOW_WINS direction for each selected category. */
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  positionLimits?: DraftPositionLimits;
  draftType: DraftTypeValue;
}

export interface DraftPickSnapshot {
  id: string;
  overall: number;
  round: number;
  slot: number;
  memberId: string;
  playerId: string;
  auto: boolean;
  isKeeper?: boolean;
}

export interface DraftAggregate {
  id: string;
  leagueId: string;
  seasonId?: string;
  status: DraftStatus;
  currentPick: number;
  totalPicks: number;
  round: number;
  direction: DraftDirection;
  startedAt: Date | null;
  completedAt: Date | null;
  pickStartedAt: Date | null;
  pickDeadlineAt: Date | null;
  pausedRemainingSeconds: number | null;
  clockDurationSeconds: number | null;
  schedulingVersion: number;
  eventSequence: number;
  participants: DraftParticipantSnapshot[];
  /**
   * League owner and co-commissioners (active members): may start, pause, resume and force
   * auto-picks. Independent of the order, so a commissioner who never picks keeps the controls.
   */
  managerUserIds: string[];
  settings: DraftSettingsSnapshot;
  picks: DraftPickSnapshot[];
  /** Per-round pre-draft pick swaps; absent entries belong to the slot holder in `participants`. */
  pickOwnerships?: DraftPickOwnershipEntry[];
}

interface DraftClockTokenBase {
  draftId: string;
  leagueId: string;
  currentPick: number;
  stateRevision: number;
  durationSeconds: number;
}

/**
 * Immutable durable clock state for one scheduling revision. League settings are deliberately
 * absent: once a revision is created, later settings edits cannot redefine its duration.
 */
export type DraftClockToken =
  | (DraftClockTokenBase & {
      status: 'LIVE';
      startedAt: Date;
      deadlineAt: Date;
      pausedRemainingSeconds: null;
    })
  | (DraftClockTokenBase & {
      status: 'PAUSED';
      startedAt: null;
      deadlineAt: null;
      pausedRemainingSeconds: number;
    })
  | (DraftClockTokenBase & {
      status: 'SCHEDULED' | 'COMPLETED';
      startedAt: null;
      deadlineAt: null;
      pausedRemainingSeconds: null;
    });

export type LiveDraftClockToken = Extract<DraftClockToken, { status: 'LIVE' }>;

export interface DraftClockScheduleReceipt {
  token: LiveDraftClockToken;
  /** The accepted BullMQ expiry job. */
  jobId: string;
  acceptedAt: Date;
  repaired: boolean;
}

export interface DraftTurn {
  round: number;
  slot: number;
  direction: DraftDirection;
  participant: DraftParticipantSnapshot;
}

export interface DraftPlayerSnapshot {
  id: string;
  name: string;
  position: string | null;
  club: string | null;
  active: boolean;
}

export type DraftPickEventPayload = {
  id: string;
  overall: number;
  round: number;
  slot: number;
  player: {
    id: string;
    name: string;
    position: string;
    club: string;
  };
  member: {
    id: string;
    displayName: string;
  };
  auto: boolean;
  madeAt: string;
  timestamp: string;
  currentPick?: number;
  status?: DraftStatus;
  nextRound?: number;
  nextDirection?: DraftDirection;
  pickStartedAt?: string | null;
  pickDeadlineAt?: string | null;
  schedulingVersion?: number;
  durationSeconds?: number;
  serverNow?: string;
  isComplete?: boolean;
};

export type DraftLifecycleEventPayload = {
  status: DraftStatus;
  schedulingVersion: number;
  durationSeconds: number;
  serverNow: string;
  pickStartedAt: string | null;
  pickDeadlineAt: string | null;
  pausedRemainingSeconds: number | null;
  /** Present on `draft:started` when pre-draft keepers were materialised at start. */
  keeperPicksCount?: number;
};

/**
 * The scheduled lobby opening. The clock does not move, so it carries the current scheduling
 * version as its state revision.
 */
export type DraftLobbyEventPayload = {
  status: 'COUNTDOWN';
  schedulingVersion: number;
  durationSeconds: number;
  serverNow: string;
  lobbyOpenAt: string;
  scheduledStartAt: string;
};

/**
 * A draft that ended before its planned last pick because no player was left to take. The picks
 * made stand; `plannedTotalPicks` keeps the total the draft started with.
 */
export type DraftPoolExhaustedEventPayload = {
  status: 'COMPLETED';
  reason: 'PLAYER_POOL_EXHAUSTED' | 'KEEPERS_FILLED';
  currentPick: number;
  plannedTotalPicks: number;
  schedulingVersion: number;
  durationSeconds: number;
  serverNow: string;
};

export type DraftCommandEventType =
  | 'draft:lobby-opened'
  | 'draft:pick-made'
  | 'draft:auto-pick'
  | 'draft:paused'
  | 'draft:resumed'
  | 'draft:pick-undone'
  | 'draft:started'
  | 'draft:completed'
  | 'draft:clock-repaired'
  | 'draft:queue-updated';

export type DraftOutboxPayload =
  | DraftPickEventPayload
  | DraftLifecycleEventPayload
  | DraftLobbyEventPayload
  | DraftPoolExhaustedEventPayload
  | null;

export interface DraftOutboxEventRecord {
  id: string;
  draftId: string;
  leagueId: string;
  event: DraftCommandEventType;
  payload: DraftOutboxPayload;
  publishState: boolean;
  sequence: number | null;
  clockRevision: number | null;
  attempts: number;
  lastError: string | null;
  lockedAt: Date | null;
  lockedBy: string | null;
  publishedAt: Date | null;
  createdAt: Date;
}

export interface DraftCommandResult<TData> {
  draftId: string;
  leagueId: string;
  isComplete: boolean;
  currentPick: number;
  events: DraftCommandEventType[];
  publishState: boolean;
  outboxEventIds: string[];
  data: TData;
}
