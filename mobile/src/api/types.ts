/**
 * What the app reads from each route. Only the fields a screen uses are listed, so the server can
 * add to an answer freely. `tests/unit/mobileContract.test.ts` in the repository root checks each of
 * these against the server type it describes; changing a route without changing this fails there.
 */
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { ForfeitSide } from '@/lib/leagues/forfeit';
import type { TeamSymbolFraming } from '@/lib/teamSymbol';

export type HomeLeagueStatus =
  | { kind: 'draft_live'; draftId: string; currentPick: number; totalPicks: number }
  | { kind: 'draft_paused'; draftId: string }
  | { kind: 'draft_scheduled'; draftId: string | null; startsAt: string | null }
  | { kind: 'round_live'; roundLabel: string; endsAt: string | null }
  | { kind: 'round_upcoming'; roundLabel: string; startsAt: string | null }
  | { kind: 'season_complete' }
  | { kind: 'season_setup' };

export interface HomeTeam {
  teamName: string;
  logoUrl: string | null;
  logoFraming?: TeamSymbolFraming;
}

export interface HomeLadderRow extends HomeTeam {
  position: number;
  wins: number;
  losses: number;
  draws: number;
  categoryWins: number;
  categoryLosses: number;
  isYou: boolean;
}

export interface HomeMatchup {
  roundLabel: string;
  status: 'live' | 'final' | 'scheduled';
  startsAt: string | null;
  endsAt: string | null;
  yourCategoryWins: number;
  opponentCategoryWins: number;
  /** The live score could not be read: the wins above are not a score. */
  scoreUnavailable?: true;
  opponent: HomeTeam | null;
  /** Final matchups only. You are always `home` here. */
  forfeit?: ForfeitSide;
  categories: {
    key: FantasyCategoryKey;
    label: string;
    shortLabel: string;
    result: 'won' | 'lost' | 'drawn' | 'pending';
    yourValue: number | null;
    opponentValue: number | null;
  }[];
}

export interface HomeLeague extends HomeTeam {
  leagueId: string;
  leagueName: string;
  role: 'commissioner' | 'manager';
  memberCount: number;
  maxTeams: number;
  timeZone: string;
  status: HomeLeagueStatus;
  record: { wins: number; losses: number; draws: number; rank: number; teams: number } | null;
  matchup: HomeMatchup | null;
  lineup: { roundLabel: string; filled: number; required: number; locksAt: string | null } | null;
  ladder: HomeLadderRow[] | null;
  tradeOffersAwaitingYou: { count: number; earliestExpiresAt: string | null };
  pendingWaiverClaims: number;
  inviteCode?: string | null;
}

/** GET /api/dashboard/home */
export interface ManagerHome {
  generatedAt: string;
  leagues: HomeLeague[];
}
