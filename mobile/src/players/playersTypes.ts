import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { LeagueCategoryColumnDto } from '@/types/leaguePlayerStats';

/** A category the league scores, in the league's order. */
export type StatColumn = LeagueCategoryColumnDto;

/** Per-game averages by category. Null when nobody recorded the stat. */
export type StatAverages = Partial<Record<FantasyCategoryKey, number | null>>;

export type LeaguePlayerStatus =
  | { kind: 'free_agent' }
  /** Won only by a claim. `decidedAt` is the first waiver run that can award them. */
  | { kind: 'waivers'; decidedAt: string }
  | { kind: 'owned'; memberId: string; teamName: string }
  | { kind: 'yours' };

export interface LeaguePlayerRow {
  id: string;
  name: string;
  club: string;
  position: string;
  gamesPlayed: number;
  averages: StatAverages;
  status: LeaguePlayerStatus;
}

/** GET /api/leagues/[id]/player-pool */
export interface LeaguePlayersPage {
  season: number | null;
  columns: StatColumn[];
  positions: string[];
  total: number;
  players: LeaguePlayerRow[];
  nextOffset: number | null;
  /** Present while adds, claims and trades are closed: why, and when they open. */
  closedReason?: string;
}

/** GET /api/leagues/[id]/players/[playerId] */
export interface LeaguePlayerDetail {
  id: string;
  name: string;
  club: string;
  position: string;
  columns: StatColumn[];
  /** Newest first. */
  seasons: { season: number; gamesPlayed: number; averages: StatAverages }[];
  status: LeaguePlayerStatus;
  yourRoster: { count: number; capacity: number };
  closedReason?: string;
}

/** GET /api/players/[id]/matches answers a list of these, newest first. */
export interface PlayerMatch {
  season: number;
  round: number;
  opponent: string;
  matchDate: string | null;
  venue: string | null;
  /** By ETL stat name, such as `inside_50s`. */
  stats: Record<string, number>;
}

/** POST /api/leagues/[id]/roster/add */
export interface RosterAddAnswer {
  playerId: string;
  dropped: { playerId: string; processingAt: string } | null;
}

/** POST /api/leagues/[id]/actions/[userId] with a DROP_PLAYER action */
export interface RosterDropAnswer {
  action: { id: string; processingAt: string };
}
