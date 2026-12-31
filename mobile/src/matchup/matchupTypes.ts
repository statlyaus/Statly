import type { ForfeitSide } from '@/lib/leagues/forfeit';
import type { PlayerAutosub } from '@/lib/leagues/matchupPlayers';
import type { TeamSymbolFraming } from '@/lib/teamSymbol';

export type MatchupStatus = 'SCHEDULED' | 'LIVE' | 'FINAL';

export type PlayerGame =
  | { state: 'BYE' }
  | {
      /** `RESULT_PENDING` is a finished game whose official result is not stored yet. */
      state: 'FINAL' | 'ABANDONED' | 'RESULT_PENDING' | 'IN_PROGRESS' | 'SCHEDULED';
      opponent: string;
      points: number | null;
      opponentPoints: number | null;
      startsAt: string | null;
    };

/** No Losers leagues only: what the club's result did to the player's numbers. */
export type ClubResultEffect =
  | {
      status: 'COUNTED';
      clubResult: 'WIN' | 'DRAW' | 'LOSS' | 'ABANDONED';
      multiplier: 1 | 0.5 | 0;
    }
  | { status: 'RESULT_PENDING' }
  | { status: 'UNRESOLVED' };

export interface MatchupPlayer {
  playerId: string;
  name: string;
  position: string;
  slot: string;
  slotIndex: number;
  club?: string;
  game?: PlayerGame;
  /** False while there is no stat line for the player, so a zero is not real. */
  hasStats: boolean;
  noLosers?: ClubResultEffect;
  /** The automatic substitution that moved the player this round. */
  autosub?: PlayerAutosub;
  categories: { category: string; shortLabel: string; value: number | null }[];
}

export interface MatchupTeam {
  id: string;
  teamName: string;
  teamLogoUrl: string | null;
  teamLogoFraming?: TeamSymbolFraming;
  players: MatchupPlayer[];
}

export interface MatchupCategory {
  category: string;
  label: string;
  shortLabel: string;
  homeValue: number | null;
  awayValue: number | null;
  direction: 'HIGH_WINS' | 'LOW_WINS';
  winner: 'home' | 'away' | 'draw';
}

export interface MatchupCard {
  id: string;
  round: number;
  phase?: 'REGULAR' | 'FINALS';
  bracketKey?: string | null;
  status: MatchupStatus;
  startsAt: string | null;
  endsAt: string | null;
  /** Final matchups only. */
  forfeit?: ForfeitSide;
  homeMember: MatchupTeam | null;
  awayMember: MatchupTeam | null;
  byeMember: { id: string; teamName: string } | null;
  homeCategoryWins: number;
  awayCategoryWins: number;
  drawnCategories: number;
  categoryRows: MatchupCategory[];
  /** No Losers leagues only: results the round is still waiting on. */
  waitingOnResults?: string[];
}

interface ScoreboardTeam {
  teamName: string;
  categoryWins: number;
}

export interface ScoreboardMatchup {
  id: string;
  status: MatchupStatus;
  isViewer: boolean;
  home: ScoreboardTeam;
  away: ScoreboardTeam;
}

/** GET /api/leagues/[id]/matchups?round=&matchup= */
export interface MatchupAnswer {
  round: number;
  availableRounds: number[];
  roundContext: {
    status: 'SCHEDULED' | 'NO_MATCHUP' | 'PENDING' | 'LOCKED' | 'FINAL';
    startsAt: string | null;
    endsAt: string | null;
  } | null;
  /** The matchup asked for, or the coach's own. Empty when they have none this round. */
  matchups: MatchupCard[];
  /** Every two-team matchup of the round, the coach's first. */
  leagueMatchups: ScoreboardMatchup[];
  /** When the newest player stats in these scores arrived. */
  statsUpdatedAt?: string | null;
  /** Whether some of them are a game's in-play numbers, before the final ones. */
  liveStats?: boolean;
}
