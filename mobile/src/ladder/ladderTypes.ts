import type { TeamSymbolFraming } from '@/lib/teamSymbol';

export interface LadderTeam {
  memberId: string;
  teamName: string;
  teamLogoUrl: string | null;
  teamLogoFraming?: TeamSymbolFraming;
  rank: number;
  wins: number;
  losses: number;
  draws: number;
  categoryWins: number;
  categoryLosses: number;
  categoryDraws: number;
  /** Places gained (+) or lost (−) in the last completed round. */
  movement: number | null;
  winPct: number | null;
  gamesBack: number;
  streak: { result: 'W' | 'L' | 'D'; count: number } | null;
  /** `chance` runs from 0 to 1. `status` is set once a place in the finals is certain or gone. */
  finals: { chance: number; status: 'CLINCHED' | 'OUT' | null } | null;
}

export interface FinalsMatchup {
  id: string;
  round: number;
  bracketKey: string | null;
  status: string;
  homeTeamName: string | null;
  awayTeamName: string | null;
  homeCategoryWins: number;
  awayCategoryWins: number;
}

/** GET /api/leagues/[id]/standings */
export interface StandingsAnswer {
  /** In ladder order. */
  teams: LadderTeam[];
  /** The places still to fill, up to the league size. Named when an imported team holds one. */
  openSpots?: { teamName: string | null }[];
  completedRounds: number[];
  liveRound: number | null;
  /** How many teams make finals. Zero without a finals series. */
  finalsTeams: number;
  scoringMode?: 'H2H_EACH_CATEGORY' | 'H2H_MOST_CATEGORIES';
  finalsMatchups?: FinalsMatchup[];
  viewerMemberId: string | null;
}

/** GET /api/leagues/[id]/members answers with a list of these. */
export interface MemberAnswer {
  id: string;
  /** The owner, a co-commissioner (`admin`) or an ordinary member. */
  role: string;
}

/** GET /api/leagues/[id]/teams/[memberId] */
export interface TeamRosterAnswer {
  memberId: string;
  teamName: string;
  teamLogoUrl: string | null;
  teamLogoFraming?: TeamSymbolFraming;
  isYours: boolean;
  players: { id: string; name: string; club: string; position: string }[];
}
