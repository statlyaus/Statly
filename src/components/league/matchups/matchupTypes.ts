import type { ClubStripCount, ClubStripGame } from '@/components/league/noLosers/ClubResultStrip';
import type { NoLosersPlayerResult } from '@/components/league/noLosers/noLosersDisplay';
import type { ForfeitSide } from '@/lib/leagues/forfeit';
import type { ActiveSlotCounts, PlayerAutosub } from '@/lib/leagues/matchupPlayers';
import { formatLeagueTime } from '@/lib/leagueTime';
import type { TeamSymbolFraming } from '@/lib/teamSymbol';

export interface LeagueMatchupsPanelProps {
  leagueId: string;
  currentUserId?: string;
  /** The league's scoring category keys, used to preview a matchup before fixtures exist. */
  categories?: readonly string[];
  /** Lets someone who can manage the league jump to where fixtures are set up. */
  onOpenSettings?: () => void;
  /** The league's IANA timezone; start times are shown in it. */
  timeZone?: string;
  /** Bloodsucker leagues: who the Bloodsucker is and which team is the viewer's (US-8 AC2). */
  bloodsucker?: { memberId: string; teamName: string } | null;
  /** The viewer's team in the league, which a phone shows on the left and first. */
  viewerMemberId?: string | null;
  /** The round in the address, read with the page. Without it the panel asks for it. */
  initialData?: MatchupReadModel | null;
}

export type MatchupSide = 'home' | 'away';

export interface MatchupModel {
  id?: string;
  round?: number;
  phase?: 'REGULAR' | 'FINALS';
  bracketKey?: string | null;
  status?: 'SCHEDULED' | 'LIVE' | 'FINAL';
  /** Totals come from live stats and can still change until the round is final. */
  provisional?: boolean;
  startsAt?: string | null;
  finalizedAt?: string | null;
  /** Final matchups only: the side that forfeited, or both. */
  forfeit?: ForfeitSide;
  homeMember?: MatchupTeamSummary | null;
  awayMember?: MatchupTeamSummary | null;
  byeMember?: { id?: string; teamName?: string; teamLogoUrl?: string | null } | null;
  homeCategoryWins?: number;
  awayCategoryWins?: number;
  drawnCategories?: number;
  categoryRows?: MatchupCategoryRow[];
  /** Opt-in provisional projected finish on LIVE matchups with remaining starters. */
  provisionalProjection?: MatchupProvisionalProjection;
  /** No Losers: why the round cannot be final yet ("Waiting on the result of ..."). */
  waitingOnResults?: string[];
  /** No Losers: each side's counted players per club, for the club-result strip. */
  noLosersClubCounts?: ClubStripCount[];
}

export interface MatchupProvisionalProjection {
  homeCategoryWins: number;
  awayCategoryWins: number;
  drawnCategories: number;
  homeRemainingStarters: number;
  awayRemainingStarters: number;
  categoryRows: MatchupCategoryRow[];
}

export interface MatchupTeamSummary {
  id?: string;
  teamName?: string;
  teamLogoUrl?: string | null;
  teamLogoFraming?: TeamSymbolFraming;
  categoryWins?: number;
  categoryLosses?: number;
  categoryDraws?: number;
  pointsFor?: number;
  pointsAgainst?: number;
  matchupWin?: boolean;
  matchupLoss?: boolean;
  matchupDraw?: boolean;
  players?: MatchupPlayerContribution[];
}

export interface MatchupCategoryRatio {
  numerator: number;
  denominator: number;
}

export interface MatchupCategoryRow {
  category: string;
  label: string;
  shortLabel: string;
  /** Null when the side has no value, such as DE% for a team with no disposals. */
  homeValue: number | null;
  awayValue: number | null;
  homeRatio?: MatchupCategoryRatio;
  awayRatio?: MatchupCategoryRatio;
  direction: 'HIGH_WINS' | 'LOW_WINS';
  winner: 'home' | 'away' | 'draw';
}

/** A player's AFL game. Footywire has no in-game score, so only a final result carries points. */
export type MatchupPlayerGame =
  | { state: 'BYE' }
  | {
      state: ClubStripGame['state'];
      opponent: string;
      points: number | null;
      opponentPoints: number | null;
      startsAt: string | null;
    };

/** One of the round's matchups on the league scoreboard. */
export interface LeagueMatchupSummary {
  id: string;
  status: 'SCHEDULED' | 'LIVE' | 'FINAL';
  isViewer: boolean;
  home: LeagueMatchupSummaryTeam;
  away: LeagueMatchupSummaryTeam;
}

export interface LeagueMatchupSummaryTeam {
  teamName: string;
  teamLogoUrl: string | null;
  teamLogoFraming?: TeamSymbolFraming;
  categoryWins: number;
}

export interface LeagueByeSummary {
  id: string;
  teamName: string;
  teamLogoUrl: string | null;
  teamLogoFraming?: TeamSymbolFraming;
}

export interface MatchupPlayerContribution {
  playerId: string;
  name: string;
  position: string;
  slot: string;
  slotIndex: number;
  /** His AFL club and its game this round. */
  club?: string;
  game?: MatchupPlayerGame;
  total: number;
  hasStats?: boolean;
  /** No Losers: the club result's multiplier, or a result not stored yet. */
  noLosers?: NoLosersPlayerResult;
  /** The automatic substitution that moved him this round. */
  autosub?: PlayerAutosub;
  categories: Array<{
    category: string;
    shortLabel: string;
    /** Null when the provider did not report this stat. */
    value: number | null;
    /** No Losers: the raw value, sent only when the club result halved or zeroed it. */
    rawValue?: number;
  }>;
}

export interface MatchupReadModel {
  round: number;
  scoringMode?: 'H2H_EACH_CATEGORY' | 'H2H_MOST_CATEGORIES';
  fixtureGenerationMode?: 'AUTOMATIC' | 'MANUAL';
  lineupSlots?: ActiveSlotCounts;
  availableRounds?: number[];
  matchups: MatchupModel[];
  /** Every two-team matchup of the round, the viewer's first. */
  leagueMatchups?: LeagueMatchupSummary[];
  /** When the newest player stats in these scores arrived. */
  statsUpdatedAt?: string | null;
  /** Whether some of them are a game's in-play numbers, before the final ones. */
  liveStats?: boolean;
  /** The viewer's own bye this round, whichever matchup is open. */
  viewerBye?: LeagueByeSummary;
  /** No Losers leagues: the round's AFL games and stored results. */
  noLosersRound?: { games: ClubStripGame[] };
  roundContext?: {
    phase?: 'REGULAR' | 'FINALS';
    status?: string;
    startsAt?: string | null;
  } | null;
  permissions?: { canManage?: boolean };
}

export function formatDateTime(value: string | null | undefined, timeZone?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  return formatLeagueTime(date, timeZone);
}

export function formatFinalsBracketLabel(bracketKey: string | null | undefined): string | null {
  if (!bracketKey) return null;
  const labels: Record<string, string> = {
    QF_1_V_4: 'Qualifying Final (1v4)',
    QF_2_V_3: 'Qualifying Final (2v3)',
    EF_3_V_6: 'Elimination Final (3v6)',
    EF_4_V_5: 'Elimination Final (4v5)',
    EF_5_V_8: 'Elimination Final (5v8)',
    EF_6_V_7: 'Elimination Final (6v7)',
    SF_1_V_4: 'Semi Final (1v4)',
    SF_2_V_3: 'Semi Final (2v3)',
    SF_1: 'Semi Final 1',
    SF_2: 'Semi Final 2',
    PF_1: 'Preliminary Final 1',
    PF_2: 'Preliminary Final 2',
    GF: 'Grand Final',
  };
  // Later rounds are keyed by where their teams come from, such as SF_1_V_EF_4_V_5.
  return labels[bracketKey] ?? finalsStage(bracketKey);
}

const FINALS_STAGES: Record<string, string> = {
  QF: 'Qualifying Final',
  EF: 'Elimination Final',
  SF: 'Semi Final',
  PF: 'Preliminary Final',
  GF: 'Grand Final',
};

/** "Semi Final" for any key that starts with SF. */
export function finalsStage(bracketKey: string): string {
  return FINALS_STAGES[bracketKey.split('_')[0]!] ?? 'Final';
}

export function matchupStatusLabel(matchup: MatchupModel, timeZone?: string): string {
  if (matchup.status === 'LIVE') return matchup.provisional ? 'Live · provisional' : 'Live';
  if (matchup.status === 'FINAL') return 'Final';
  const startsAt = formatDateTime(matchup.startsAt, timeZone);
  return startsAt ? `Starts ${startsAt}` : 'Not started';
}

export function matchupResultLine(matchup: MatchupModel): string {
  const home = matchup.homeCategoryWins ?? 0;
  const away = matchup.awayCategoryWins ?? 0;
  const homeName = matchup.homeMember?.teamName ?? 'Home';
  const awayName = matchup.awayMember?.teamName ?? 'Away';
  const drawn = matchup.drawnCategories ? `, ${matchup.drawnCategories} drawn` : '';
  if (matchup.status === 'SCHEDULED' || !matchup.status) return 'Not started';
  if (matchup.forfeit === 'both') return 'Both teams lost by forfeit: neither could play';
  if (matchup.forfeit) {
    const [winner, loser] =
      matchup.forfeit === 'away' ? [homeName, awayName] : [awayName, homeName];
    return `Won by forfeit: ${loser} could not play, so ${winner} won every category`;
  }
  if (home === away) {
    return matchup.status === 'FINAL'
      ? `Drawn ${home}–${away}${drawn}`
      : `Level ${home}–${away}${drawn}`;
  }
  const leader = home > away ? homeName : awayName;
  const margin = Math.abs(home - away);
  return matchup.status === 'FINAL'
    ? `${leader} won ${Math.max(home, away)}–${Math.min(home, away)}${drawn}`
    : `${leader} lead by ${margin} ${margin === 1 ? 'category' : 'categories'}${drawn}`;
}
