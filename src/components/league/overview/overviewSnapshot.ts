import type {
  OverviewWaiverClaim,
  OverviewWaiversStatus,
} from '@/components/league/useOverviewWaiverClaims';
import type { StandingsData } from '@/components/league/standings/standingsFormat';
import type { BoxScoreCategory } from '@/components/scores/MatchupScore';
import { readForfeit, viewerForfeitLine, type ForfeitSide } from '@/lib/leagues/forfeit';
import type { LeagueTradeDigest } from '@/server/leagues/trades/tradeContracts';
import type { League, LeagueMember } from '@/types/leagues';
import type { TeamSymbolFraming } from '@/lib/teamSymbol';

export type OverviewTarget =
  | 'players'
  | 'matchups'
  | 'lineup'
  | 'standings'
  | 'teams'
  | 'trades'
  | 'waivers'
  | 'draft'
  | 'league-settings';

export interface LeagueOverviewPanelProps {
  league: League;
  activeMembers: LeagueMember[];
  currentUserId?: string;
  currentMember?: LeagueMember;
  draftStatusLabel: string;
  waiverPriorityIndex: number;
  waiverPriorityLabel: string;
  waiverPolicyLabel: string;
  categoryLabels: string[];
  /** Missing when the server could not read it. A league with no offers has an empty digest. */
  tradeDigest?: LeagueTradeDigest | null;
  onRetryTrades: () => void;
  retryingTrades?: boolean;
  waiverClaims: OverviewWaiverClaim[];
  waiversStatus: OverviewWaiversStatus;
  /** What the coach has left to bid, in a FAAB league. Missing until it loads. */
  faabRemaining?: number;
  onRetryWaivers: () => void;
  onNavigate: (target: OverviewTarget) => void;
  /** The ladder, from the Standings read model. Null until it loads. */
  standings?: StandingsData | null;
  onRefreshStandings?: () => void;
  /** Read with the page. Missing when the page opened on another tab or could not read it. */
  initialOverview?: LeagueOverviewSnapshot | null;
  /** Commissioners get a first-run checklist while the league is not ready to start. */
  isCommissioner?: boolean;
  /** Real reasons the draft cannot start, from the draft readiness payload. */
  draftBlockers?: readonly { id?: string; code?: string; message: string }[];
}

/* Shapes read from GET /api/leagues/[id]/matchups (LeagueMatchupReadModel). Parsed defensively. */
export interface MatchupSide {
  id: string;
  teamName: string;
  teamLogoUrl: string | null;
  teamLogoFraming?: TeamSymbolFraming;
}

export interface CategoryRow {
  category: string;
  label: string;
  shortLabel: string;
  homeValue: number | null;
  awayValue: number | null;
  winner: 'home' | 'away' | 'draw' | null;
}

export interface RoundMatchup {
  status: 'SCHEDULED' | 'LIVE' | 'FINAL';
  startsAt: string | null;
  homeMember: MatchupSide | null;
  awayMember: MatchupSide | null;
  byeMember: MatchupSide | null;
  homeCategoryWins: number;
  awayCategoryWins: number;
  /** Final matchups only: the side that forfeited, or both. */
  forfeit?: ForfeitSide;
  categoryRows: CategoryRow[];
}

export interface StandingRow {
  memberId: string;
  teamName: string;
  teamLogoUrl: string | null;
  wins: number;
  losses: number;
  draws: number;
  categoryWins: number;
  categoryLosses: number;
  categoryDraws: number;
}

export interface RoundSnapshot {
  round: number;
  roundEndsAt: string | null;
  nextLineupLock: LineupLock | null;
  matchup: RoundMatchup | null;
  standings: StandingRow[];
}

/** What the server reads for the Overview tab, so its cards do not wait for the browser to ask. */
export interface LeagueOverviewSnapshot {
  round: RoundSnapshot;
}

/** The league's next lineup lock: the whole round's, or its first game when players lock one by one. */
export interface LineupLock {
  round: number;
  at: string;
  wholeRound: boolean;
}

export type SnapshotState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'failed'; retrying: boolean }
  | { status: 'ready'; snapshot: RoundSnapshot };

export function resultLine(matchup: RoundMatchup, viewerIsAway: boolean): string {
  const yours = viewerIsAway ? matchup.awayCategoryWins : matchup.homeCategoryWins;
  const theirs = viewerIsAway ? matchup.homeCategoryWins : matchup.awayCategoryWins;
  const margin = Math.abs(yours - theirs);
  const categories = `${margin} ${margin === 1 ? 'category' : 'categories'}`;
  if (matchup.forfeit) return viewerForfeitLine(matchup.forfeit, viewerIsAway ? 'away' : 'home');
  if (matchup.status === 'FINAL') {
    if (yours === theirs) return `Drawn ${yours}–${theirs}`;
    return yours > theirs ? `You won ${yours}–${theirs}` : `You lost ${yours}–${theirs}`;
  }
  if (matchup.status === 'LIVE') {
    if (yours === theirs) return 'Scores level';
    return yours > theirs ? `You lead by ${categories}` : `You trail by ${categories}`;
  }
  return 'Not started';
}

export function toBoxScore(matchup: RoundMatchup, viewerIsAway: boolean): BoxScoreCategory[] {
  const started = matchup.status !== 'SCHEDULED';
  return matchup.categoryRows.map((row) => {
    const yourSide = viewerIsAway ? 'away' : 'home';
    const result: BoxScoreCategory['result'] =
      !started || row.winner === null
        ? 'pending'
        : row.winner === 'draw' && matchup.forfeit !== 'both'
          ? 'drawn'
          : row.winner === yourSide
            ? 'won'
            : 'lost';
    return {
      key: row.category,
      label: row.label,
      shortLabel: row.shortLabel,
      result,
      yourValue: started ? (viewerIsAway ? row.awayValue : row.homeValue) : null,
      opponentValue: started ? (viewerIsAway ? row.homeValue : row.awayValue) : null,
    };
  });
}

export function formatLeagueDateTime(
  value: string | null | undefined,
  timeZone?: string
): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-AU', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: 'numeric',
      minute: '2-digit',
      timeZone,
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

/* ---------- defensive parsing of the matchups read model ---------- */

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

export function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function stringOrNull(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function parseSide(value: unknown): MatchupSide | null {
  if (!isObject(value) || typeof value.id !== 'string') return null;
  return {
    id: value.id,
    teamName: stringOrNull(value.teamName) ?? 'Team',
    teamLogoUrl: stringOrNull(value.teamLogoUrl),
    ...parseFraming(value.teamLogoFraming),
  };
}

function parseFraming(value: unknown): { teamLogoFraming?: TeamSymbolFraming } {
  if (!isObject(value)) return {};
  const positionX = numberOrNull(value.positionX);
  const positionY = numberOrNull(value.positionY);
  const zoom = numberOrNull(value.zoom);
  return positionX === null || positionY === null || zoom === null
    ? {}
    : { teamLogoFraming: { positionX, positionY, zoom } };
}

export function parseMatchup(value: unknown): RoundMatchup | null {
  if (!isObject(value)) return null;
  const status = value.status === 'LIVE' || value.status === 'FINAL' ? value.status : 'SCHEDULED';
  const rows = Array.isArray(value.categoryRows) ? value.categoryRows : [];
  const forfeit = readForfeit(value.forfeit);
  return {
    status,
    startsAt: stringOrNull(value.startsAt),
    homeMember: parseSide(value.homeMember),
    awayMember: parseSide(value.awayMember),
    byeMember: parseSide(value.byeMember),
    homeCategoryWins: numberOr(value.homeCategoryWins, 0),
    awayCategoryWins: numberOr(value.awayCategoryWins, 0),
    ...(forfeit ? { forfeit } : {}),
    categoryRows: rows.filter(isObject).map((row) => ({
      category: String(row.category ?? ''),
      label: stringOrNull(row.label) ?? String(row.category ?? ''),
      shortLabel: stringOrNull(row.shortLabel) ?? String(row.category ?? ''),
      homeValue: numberOrNull(row.homeValue),
      awayValue: numberOrNull(row.awayValue),
      winner:
        row.winner === 'home' || row.winner === 'away' || row.winner === 'draw' ? row.winner : null,
    })),
  };
}

export function parseStanding(value: unknown): StandingRow | null {
  if (!isObject(value) || typeof value.memberId !== 'string') return null;
  return {
    memberId: value.memberId,
    teamName: stringOrNull(value.teamName) ?? 'Team',
    teamLogoUrl: stringOrNull(value.teamLogoUrl),
    wins: numberOr(value.wins, 0),
    losses: numberOr(value.losses, 0),
    draws: numberOr(value.draws, 0),
    categoryWins: numberOr(value.categoryWins, 0),
    categoryLosses: numberOr(value.categoryLosses, 0),
    categoryDraws: numberOr(value.categoryDraws, 0),
  };
}

function parseLineupLock(value: unknown): LineupLock | null {
  if (!isObject(value) || typeof value.round !== 'number') return null;
  const at = stringOrNull(value.at);
  return at ? { round: value.round, at, wholeRound: value.wholeRound === true } : null;
}

export function parseRoundSnapshot(
  payload: unknown,
  currentMemberId: string | undefined
): RoundSnapshot | null {
  if (!isObject(payload) || payload.success !== true || !isObject(payload.data)) return null;
  const data = payload.data;
  const matchups = (Array.isArray(data.matchups) ? data.matchups : [])
    .map(parseMatchup)
    .filter((matchup): matchup is RoundMatchup => matchup !== null);
  const viewerMatchup =
    matchups.find(
      (matchup) =>
        matchup.homeMember?.id === currentMemberId ||
        matchup.awayMember?.id === currentMemberId ||
        matchup.byeMember?.id === currentMemberId
    ) ?? null;
  const roundContext = isObject(data.roundContext) ? data.roundContext : null;
  return {
    round: numberOr(data.round, 1),
    roundEndsAt: roundContext ? stringOrNull(roundContext.endsAt) : null,
    nextLineupLock: parseLineupLock(data.nextLineupLock),
    matchup: viewerMatchup,
    standings: (Array.isArray(data.standings) ? data.standings : [])
      .map(parseStanding)
      .filter((row): row is StandingRow => row !== null),
  };
}
