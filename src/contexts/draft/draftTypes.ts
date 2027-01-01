import type {
  DraftClockPayload,
  DraftRoomSnapshotPayload,
} from '@/services/realtime/draftStateWire';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import type { DraftOperationalReadiness } from '@/types/draftReadiness';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';
import type {
  DraftState as DraftCore,
  DraftPlayer,
  DraftPick,
  DraftParticipant,
} from '@/types/draft';

export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export interface DraftLiveState {
  onClockTeamId?: string;
  currentPick?: number;
  isYourTurn?: boolean;
  clock?: DraftClockPayload;
  revision?: number;
  clockReceivedAt?: number;
}

export interface LegacyDraftSnapshot {
  draft: DraftCore | null;
  participants:
    DraftParticipant[] | Record<string, DraftParticipant> | Map<string, DraftParticipant>;
  picks: DraftPick[] | Record<string, DraftPick> | Map<string, DraftPick>;
  availablePlayers?: DraftPlayer[] | Record<string, DraftPlayer> | Map<string, DraftPlayer>;
  draftReadiness?: DraftOperationalReadiness | null;
  selectedCategories?: FantasyCategoryKey[] | null;
  statSeason?: number | null;
  statSeasons?: number[] | null;
  liveState?: DraftLiveState | null;
  ts?: number; // server event time (ms)
  throughSequence?: number;
}

export type DraftSnapshot = LegacyDraftSnapshot | DraftRoomSnapshotPayload;

export type DraftDeltaType =
  'PICK_MADE' | 'PLAYER_REMOVED' | 'PLAYER_ADDED' | 'QUEUE_UPDATED' | 'STATE_PATCH' | 'SNAPSHOT';

export interface DraftDelta {
  type: DraftDeltaType;
  payload: unknown;
  ts?: number;
  revision?: number;
}

export interface DraftWatchlistItem {
  id: string;
  playerId: string;
  priority: number;
  rank: number;
  addedAt: string;
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
  player: {
    id: string;
    name: string;
    position: string;
    club: string;
  };
}

export interface DraftState {
  draft: DraftCore | null;
  participants: DraftParticipant[];
  picks: DraftPick[];
  availablePlayers: DraftPlayer[];
  /** Hydrated player records retained across picks so drafted squads keep Z-score & bye data. */
  playerDirectory?: Record<string, DraftPlayer>;
  draftReadiness: DraftOperationalReadiness | null;
  selectedCategories: FantasyCategoryKey[];
  /** The league's direction per selected category, from the player pool response. */
  categoryDirections: Partial<Record<FantasyCategoryKey, CategoryDirection>>;
  /** The league's starter counts per line, from the player pool response; null until loaded. */
  positionLimits?: DraftPositionLimits | null;
  /** The season being drafted, from the player pool response; null until loaded. */
  seasonYear?: number | null;
  statSeason: number | null;
  statSeasons: number[];
  watchlistItems: DraftWatchlistItem[];
  pendingWatchlistPlayerIds: string[];
  liveState: DraftLiveState;
  connection: {
    status: ConnectionStatus;
    latencyMs?: number;
    lastEventAt?: number;
    lastRevision?: number;
    lastSequence?: number;
    protocol?: 1 | 2;
    generation?: number;
    draftId?: string;
    needsResync?: boolean;
    /** When a database read (snapshot or persisted-pick backfill) last brought the board up to date. */
    lastPersistedSyncAt?: number;
  };
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  /** The manager's own pick command, scoped so a rejected pick never replaces the room. */
  pickFeedback: DraftPickFeedback | null;
  /** A failed start command, scoped so it never replaces the room. */
  startFeedback: { message: string } | null;
}

export interface DraftPickFeedback {
  status: 'submitting' | 'failed';
  playerId: string;
  playerName?: string;
  message?: string;
  /**
   * What the manager can do next: retry the same pick, refresh because the server may already have
   * saved it, or choose another player because this one is gone or it is not their turn.
   */
  recovery?: 'retry' | 'refresh' | 'choose-another';
}

export interface DraftContextValue extends DraftState {
  draftId: string;
  userId: string;
  makePick: (playerId: string) => Promise<void>;
  startDraft: () => Promise<void>;
  /**
   * A commissioner makes the pick whose clock ran out with no expiry job to make it. Throws the
   * server's reason when it refuses (not overdue, or already made).
   */
  forceAutoPick: () => Promise<void>;
  /** Saves the whole queue and returns it as saved. `basePlayerIds` is the saved queue it changes. */
  updateQueue: (queue: string[], basePlayerIds: string[]) => Promise<string[]>;
  addToWatchlist: (playerId: string) => Promise<void>;
  saveWatchlistNote?: (playerId: string, notes: string) => Promise<void>;
  removeFromWatchlist: (playerId: string) => Promise<void>;
  toggleWatchlist: (playerId: string) => Promise<void>;
  isInWatchlist: (playerId: string) => boolean;
  forceRefresh: () => Promise<void>;
  /** Live updates keep failing or are switched off, so the room offers a reload. */
  liveUpdatesDown: boolean;
  setStatSeason: (season: number) => Promise<void>;
  canMakePick: boolean;
  /** On the clock in a live draft; unlike canMakePick it stays true while a pick is submitting. */
  isYourTurn: boolean;
  dismissPickFeedback: () => void;
  dismissStartFeedback: () => void;
}
