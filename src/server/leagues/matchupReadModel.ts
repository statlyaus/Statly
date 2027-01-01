import 'server-only';

import type { Prisma } from '@prisma/client';

import { ensureDefaultLineups } from '@/server/leagues/defaultLineups';
import { resolveCurrentCompetitionRound } from '@/server/leagues/currentCompetitionRound';
import { NO_LIVE_STATS, readLiveRoundStats, startedByLiveStats } from './liveRoundStats';
import { loadReusedRoundEtlData } from './reusedRoundEtlData';
import { readWithRoundEtlDataCache } from './roundEtlDataCache';
import {
  mirrorForfeit,
  readForfeit,
  readStoredForfeit,
  type ForfeitSide,
} from '@/lib/leagues/forfeit';
import { isRemainingStarter, type PlayerAutosub } from '@/lib/leagues/matchupPlayers';
import { logger } from '@/lib/logger';
import { pooledRatio } from '@/lib/players/ratioStats';
import { readPerGameValue, readSeasonRatioTotals } from '@/lib/players/readPerGameValue';
import { prisma } from '@/lib/prisma';
import { listLatestSeasonStatPlayers } from '@/server/players/playerPoolReadModel';
import { getTeamName } from '@/lib/teamLogos';
import {
  FANTASY_CATEGORIES,
  categoryAggregation,
  categoryStatInputs,
  isFantasyCategoryKey,
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { PlayerSeasonStatSource } from '@/types/players';

import {
  activeSeasonIdOf,
  activeSeasonRoundWhere,
  currentFixtureMatchupWhere,
  currentFixtureRoundWhere,
  REOPENED_MATCHUP,
} from './activeSeason';
import { syncBloodsuckerBites } from './bloodsuckerBiteGrant';
import { publishBiteGrantActivity } from './bloodsuckerGrantActivity';
import { normalizeCategoryDirections } from './categoryDirections';
import { normalizeCompetitionRules } from './competitionRules';
import { synchronizeFinalsFixtures } from './finalsService';
import {
  loadFinalMatchupSnapshots,
  recordFinalRoundRescores,
  type MatchupResultSnapshot,
  type ResultCorrection,
} from './finalRoundRescoreAudit';
import type { FinalsTeamCount } from './finalsProgression';
import { resolveBloodsuckerMemberId } from './leagueFormat';
import { AutosubStaleStateError, resolveAndPersistLineupAutosubs } from './lineupAutosubService';
import {
  normalizeLiveStatRows,
  normalizeRoundMatchStatus,
  type NormalizedLiveStatRow,
  type NormalizedRoundMatchStatus,
  type RawLiveStatRow,
  type RawRoundMatch,
} from './liveStatsAdapter';
import {
  aggregateLineupCategoryTotals,
  scoreForfeit,
  scoreHeadToHeadCategories,
  sumCategoryTotals,
  type CategoryTotals,
} from './matchupScoringEngine';
import {
  loadNoLosersRoundContext,
  noLosersPlayerScoreRows,
  noLosersPlayerView,
  noLosersWaitingOn,
  scoreNoLosersLineup,
  type NoLosersLineupScore,
  type NoLosersPlayerView,
  type NoLosersRoundContext,
  type StoredAflMatchResult,
} from './noLosersScoring';
import {
  buildNoLosersClubStrip,
  countCountedPlayersByClub,
  loadRoundAflResults,
  storedNoLosersPlayerView,
  type NoLosersClubCount,
  type NoLosersStripGame,
  type StoredNoLosersPlayerScore,
} from './noLosersScreens';
import { gamesByClub, playerGameFields, type PlayerGame } from './playerGames';
import { loadRoundForfeits } from './roundForfeits';
import { calculateStandingsRows } from './standingsService';
import { inferUnselectedDidNotPlay, loadTeamSheetStatlyPlayerIds } from './unselectedPlayers';
import {
  buildLeagueStandings,
  type CurrentLeagueMember,
  type LeagueStandingReadRow,
} from './standingsReadModel';
import { resolveNextLineupLock } from './lineupService';
import { normalizeLineupSlots } from './lineupSettings';
import type {
  CategoryScoreResult,
  LeagueLineupSlot,
  LeagueScoringMode,
  MatchupScoreResult,
  RatioParts,
} from './scoringTypes';
import {
  TEAM_SYMBOL_FRAMING_SELECT,
  teamLogoFramingFields,
  type TeamSymbolFraming,
} from '@/lib/teamSymbol';

type MatchupTeamSide = 'home' | 'away' | 'draw';

/** A league member as the matchup reads load them. */
type MatchupMemberRow = Omit<CurrentLeagueMember, 'draftSlot'> & {
  /** Required: a finalist who has left forfeits, so a read without it would show their score. */
  isActive: boolean;
};

const MATCHUP_MEMBER_SELECT = {
  id: true,
  teamName: true,
  teamLogoUrl: true,
  ...TEAM_SYMBOL_FRAMING_SELECT,
  isActive: true,
} satisfies Prisma.LeagueMemberSelect;

export interface LeagueMatchupTeamSummary {
  id: string;
  teamName: string;
  teamLogoUrl: string | null;
  /** Only when the owner moved or zoomed the symbol in team settings. */
  teamLogoFraming?: TeamSymbolFraming;
  categoryWins: number;
  categoryLosses: number;
  categoryDraws: number;
  pointsFor: number;
  pointsAgainst: number;
  matchupWin: boolean;
  matchupLoss: boolean;
  matchupDraw: boolean;
  players: LeagueMatchupPlayerContribution[];
}

export interface LeagueMatchupCategoryRow {
  category: FantasyCategoryKey;
  label: string;
  shortLabel: string;
  /** Null when the side has no value, such as DE% for a team with no disposals. */
  homeValue: number | null;
  awayValue: number | null;
  homeRatio?: RatioParts;
  awayRatio?: RatioParts;
  direction: 'HIGH_WINS' | 'LOW_WINS';
  winner: MatchupTeamSide;
}

export interface LeagueMatchupPlayerContribution {
  playerId: string;
  name: string;
  position: string;
  slot: string;
  slotIndex: number;
  /** His AFL club, and its game this round when the fixture is loaded. */
  club?: string;
  game?: PlayerGame;
  total: number;
  /** False when the provider has no stat line for the player yet; values are then not real zeros. */
  hasStats: boolean;
  /** No Losers leagues only: the player's club result and multiplier, or why it is not known yet. */
  noLosers?: NoLosersPlayerView;
  /** The automatic substitution that moved him this round. */
  autosub?: PlayerAutosub;
  categories: Array<{
    category: FantasyCategoryKey;
    shortLabel: string;
    /** Null when the provider did not report this stat for the player. */
    value: number | null;
    /** No Losers: the player's raw value, present only when his club result halved or zeroed it. */
    rawValue?: number;
  }>;
}

export interface LeagueMatchupCard {
  id: string;
  round: number;
  phase?: 'REGULAR' | 'FINALS';
  bracketKey?: string | null;
  status: 'SCHEDULED' | 'LIVE' | 'FINAL';
  /** True when the totals come from live stats and the matchup is not final yet. */
  provisional: boolean;
  startsAt: string | null;
  endsAt: string | null;
  finalizedAt: string | null;
  winnerMemberId: string | null;
  /** Final matchups only: the side that forfeited, or both. */
  forfeit?: ForfeitSide;
  homeMember: LeagueMatchupTeamSummary | null;
  awayMember: LeagueMatchupTeamSummary | null;
  byeMember: {
    id: string;
    teamName: string;
    teamLogoUrl: string | null;
    teamLogoFraming?: TeamSymbolFraming;
  } | null;
  homeCategoryWins: number;
  awayCategoryWins: number;
  drawnCategories: number;
  categoryRows: LeagueMatchupCategoryRow[];
  /**
   * Opt-in provisional projected finish on LIVE matchups with remaining starters:
   * actual totals plus remaining starters' prior-season per-game averages.
   */
  provisionalProjection?: MatchupProvisionalProjection;
  /** No Losers leagues only: why the round cannot be final yet ("Waiting on the result of ..."). */
  waitingOnResults?: string[];
  /** No Losers leagues only: each side's counted players per club, for the club-result strip. */
  noLosersClubCounts?: NoLosersClubCount[];
}

export interface MatchupProvisionalProjection {
  homeCategoryWins: number;
  awayCategoryWins: number;
  drawnCategories: number;
  homeRemainingStarters: number;
  awayRemainingStarters: number;
  categoryRows: LeagueMatchupCategoryRow[];
}

/** One of the round's matchups as the league scoreboard lists it. */
export interface LeagueMatchupSummary {
  id: string;
  status: LeagueMatchupCard['status'];
  /** The requesting manager plays in it. */
  isViewer: boolean;
  home: LeagueMatchupSummaryTeam;
  away: LeagueMatchupSummaryTeam;
}

type LeagueMatchupSummaryTeam = Pick<
  LeagueMatchupTeamSummary,
  'id' | 'teamName' | 'teamLogoUrl' | 'teamLogoFraming'
> & { categoryWins: number };

export interface LeagueMatchupReadModel {
  leagueId: string;
  round: number;
  competitionStatus: 'SETUP' | 'PUBLISHED' | 'PENDING' | 'ACTIVE' | 'COMPLETE';
  scoringMode: LeagueScoringMode;
  fixtureGenerationMode: 'AUTOMATIC' | 'MANUAL';
  categories: FantasyCategoryKey[];
  lineupSlots: ReturnType<typeof normalizeLineupSlots>;
  categoryDirections: ReturnType<typeof normalizeCategoryDirections>;
  availableRounds: number[];
  roundContext: {
    round: number;
    aflRound: number | null;
    phase: 'REGULAR' | 'FINALS';
    status: 'SCHEDULED' | 'NO_MATCHUP' | 'PENDING' | 'LOCKED' | 'FINAL';
    startsAt: string | null;
    endsAt: string | null;
    fallbackLockAt: string | null;
  } | null;
  /** The league's next lineup lock, whichever round is open. */
  nextLineupLock: { round: number; at: string; wholeRound: boolean } | null;
  /** The requested matchup, or by default the viewer's (his bye when he has one). */
  matchups: LeagueMatchupCard[];
  /** Every two-team matchup of the round, the viewer's first. */
  leagueMatchups: LeagueMatchupSummary[];
  /** When the newest player stats in these scores arrived. Null before any have. */
  statsUpdatedAt: string | null;
  /** Whether some of these scores come from a game's in-play numbers, before the final ones. */
  liveStats: boolean;
  /** The viewer's own bye this round, whichever matchup is open, so they can go back to it. */
  viewerBye?: Pick<LeagueMatchupTeamSummary, 'id' | 'teamName' | 'teamLogoUrl' | 'teamLogoFraming'>;
  /** No Losers leagues only: the round's games and stored results (BR-41). */
  noLosersRound?: { games: NoLosersStripGame[] };
  standings: LeagueStandingReadRow[];
  permissions: {
    canManage: boolean;
  };
}

function toIsoString(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

/** A stored null (a team with no disposals has no DE%) stays unavailable; anything else reads as before. */
function readStoredCategoryValue(value: unknown): number | null {
  if (value === null) return null;
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** A stored ratio category's round inputs; anything malformed reads as absent. */
function readStoredRatioParts(value: unknown): RatioParts | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const { numerator, denominator } = value as Record<string, unknown>;
  return typeof numerator === 'number' &&
    Number.isFinite(numerator) &&
    typeof denominator === 'number' &&
    Number.isFinite(denominator)
    ? { numerator, denominator }
    : undefined;
}

export function parseStoredCategoryRows(categoriesJson: unknown): Array<{
  category: FantasyCategoryKey;
  homeValue: number | null;
  awayValue: number | null;
  homeRatio?: RatioParts;
  awayRatio?: RatioParts;
  direction: 'HIGH_WINS' | 'LOW_WINS';
  winner: MatchupTeamSide;
  forfeit?: ForfeitSide;
}> {
  if (!Array.isArray(categoriesJson)) return [];

  return categoriesJson.flatMap((row: unknown) => {
    if (!row || typeof row !== 'object') return [];
    const source = row as Record<string, unknown>;
    const category = source.category;
    if (!isFantasyCategoryKey(category)) return [];
    const winner = source.winner;
    const direction = source.direction;
    const homeRatio = readStoredRatioParts(source.homeRatio);
    const awayRatio = readStoredRatioParts(source.awayRatio);
    const forfeit = readForfeit(source.forfeit);

    return [
      {
        category,
        homeValue: readStoredCategoryValue(source.homeValue),
        awayValue: readStoredCategoryValue(source.awayValue),
        ...(homeRatio ? { homeRatio } : {}),
        ...(awayRatio ? { awayRatio } : {}),
        direction: direction === 'LOW_WINS' ? 'LOW_WINS' : 'HIGH_WINS',
        winner: winner === 'home' || winner === 'away' || winner === 'draw' ? winner : 'draw',
        ...(forfeit ? { forfeit } : {}),
      },
    ];
  });
}

/**
 * Each member's season value for one category across finalized score rows. A sum category adds
 * the round values. A ratio category (DE%) is the season numerator over the season denominator
 * (owner decision 2026-11-11), never a sum or mean of round percentages, and is null when the
 * member had no season denominator. A round stored without its ratio parts (scored before they
 * were kept) adds nothing to the ratio.
 */
export function aggregateFinalizedCategoryTotals(
  scores: ReadonlyArray<{ memberId: string; categoriesJson: unknown }>,
  category: FantasyCategoryKey
): Map<string, number | null> {
  const aggregation = categoryAggregation(category);
  const totalsByMemberId = new Map<string, number>();
  const partsByMemberId = new Map<string, RatioParts>();

  for (const score of scores) {
    // Finalized score rows are normalized so the owning member is the home side.
    const selectedCategory = parseStoredCategoryRows(score.categoriesJson).find(
      (row) => row.category === category
    );
    totalsByMemberId.set(
      score.memberId,
      (totalsByMemberId.get(score.memberId) ?? 0) + (selectedCategory?.homeValue ?? 0)
    );
    const parts = partsByMemberId.get(score.memberId) ?? { numerator: 0, denominator: 0 };
    partsByMemberId.set(score.memberId, {
      numerator: parts.numerator + (selectedCategory?.homeRatio?.numerator ?? 0),
      denominator: parts.denominator + (selectedCategory?.homeRatio?.denominator ?? 0),
    });
  }

  if (aggregation.kind === 'sum') return totalsByMemberId;
  return new Map(
    [...partsByMemberId].map(([memberId, { numerator, denominator }]) => [
      memberId,
      denominator > 0 ? (numerator / denominator) * aggregation.scale : null,
    ])
  );
}

/** One league season's fixture, and the category to total over its final regular-season scores. */
export interface FinalizedCategoryScope {
  leagueId: string;
  seasonId: string;
  fixtureVersion: number;
  category: FantasyCategoryKey;
}

/** One member's value and ratio parts for one category in each final score, in round order. */
export interface StoredCategoryValues {
  memberId: string;
  category: FantasyCategoryKey;
  stored: Array<[homeValue: unknown, homeRatio: unknown]>;
}

/**
 * Each member's stored values for the asked categories, without reading the other categories: a
 * season's stored scores are hundreds of kilobytes. The database only picks each score's row for the
 * category; `aggregateFinalizedCategoryTotals` still reads its value, nulls and malformed rows. The
 * path is strict and silent, so a stored value that is not a list gives no row, as it does there. A
 * member's categories list the same scores in the same order. `OFFSET 0` keeps PostgreSQL from
 * merging the subquery, which would search each score once for the value and again for the ratio.
 */
export async function loadFinalizedCategoryValues(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  scopes: readonly FinalizedCategoryScope[]
): Promise<StoredCategoryValues[]> {
  if (scopes.length === 0) return [];
  return client.$queryRaw<StoredCategoryValues[]>`
    SELECT picked."memberId", picked."category",
           jsonb_agg(
             jsonb_build_array(picked."row" -> 'homeValue', picked."row" -> 'homeRatio')
             ORDER BY picked."round", picked."id"
           ) AS "stored"
      FROM (
             SELECT score."memberId", scope."category", score."round", score."id",
                    jsonb_path_query_first(
                      score."categoriesJson",
                      'strict $[*] ? (@.category == $category)',
                      jsonb_build_object('category', scope."category"),
                      true
                    ) AS "row"
               FROM (
                      SELECT DISTINCT *
                        FROM "unnest"(
                          ${scopes.map((scope) => scope.leagueId)}::text[],
                          ${scopes.map((scope) => scope.seasonId)}::text[],
                          ${scopes.map((scope) => scope.fixtureVersion)}::int[],
                          ${scopes.map((scope) => scope.category)}::text[]
                        )
                    ) AS scope("leagueId", "seasonId", "fixtureVersion", "category")
               JOIN "LeagueMatchupScore" score
                 ON score."leagueId" = scope."leagueId"
                AND score."seasonId" = scope."seasonId"
                AND score."status" = 'FINAL'
               JOIN "LeagueMatchup" matchup
                 ON matchup."id" = score."matchupId"
                AND matchup."fixtureVersion" = scope."fixtureVersion"
                AND matchup."phase" = 'REGULAR'
             OFFSET 0
           ) AS picked
     GROUP BY picked."memberId", picked."category"`;
}

/**
 * `aggregateFinalizedCategoryTotals` for one category per league season. The leagues share one map
 * because a member belongs to one league.
 */
export async function loadFinalizedCategoryTotals(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  scopes: readonly FinalizedCategoryScope[]
): Promise<Map<string, number | null>> {
  const rows = await loadFinalizedCategoryValues(client, scopes);
  return new Map(
    rows.flatMap(({ memberId, category, stored }) => [
      ...aggregateFinalizedCategoryTotals(
        stored.map(([homeValue, homeRatio]) => ({
          memberId,
          categoriesJson: [{ category, homeValue, homeRatio }],
        })),
        category
      ),
    ])
  );
}

/** A matchup's category rows from the away member's side: values, ratios, winner, forfeit swapped. */
export function mirrorCategoryRows<Row extends CategoryScoreResult>(rows: readonly Row[]): Row[] {
  return rows.map((row) => {
    const { homeRatio, awayRatio, ...rest } = row;
    return {
      ...rest,
      homeValue: row.awayValue,
      awayValue: row.homeValue,
      ...(homeRatio && awayRatio ? { homeRatio: awayRatio, awayRatio: homeRatio } : {}),
      winner: row.winner === 'home' ? 'away' : row.winner === 'away' ? 'home' : 'draw',
      ...(row.forfeit ? { forfeit: mirrorForfeit(row.forfeit) } : {}),
    } as Row;
  });
}

function buildCategoryRows({
  categories,
  categoryDirections,
  categoriesJson,
}: {
  categories: FantasyCategoryKey[];
  categoryDirections: ReturnType<typeof normalizeCategoryDirections>;
  categoriesJson: unknown;
}): LeagueMatchupCategoryRow[] {
  const storedRowsByCategory = new Map(
    parseStoredCategoryRows(categoriesJson).map((row) => [row.category, row])
  );

  return categories.map((category) => {
    const storedRow = storedRowsByCategory.get(category);
    const meta = FANTASY_CATEGORIES[category];

    return {
      category,
      label: meta?.label ?? category,
      shortLabel: meta?.shortLabel ?? meta?.abbrev ?? category,
      homeValue: storedRow ? storedRow.homeValue : 0,
      awayValue: storedRow ? storedRow.awayValue : 0,
      ...(storedRow?.homeRatio ? { homeRatio: storedRow.homeRatio } : {}),
      ...(storedRow?.awayRatio ? { awayRatio: storedRow.awayRatio } : {}),
      direction: storedRow?.direction ?? categoryDirections[category] ?? 'HIGH_WINS',
      winner: storedRow?.winner ?? 'draw',
    };
  });
}

function buildTeamSummary({
  member,
  score,
  players,
}: {
  member: MatchupMemberRow | null;
  score:
    | {
        categoryWins: number;
        categoryLosses: number;
        categoryDraws: number;
        pointsFor: number;
        pointsAgainst: number;
        matchupWin: boolean;
        matchupLoss: boolean;
        matchupDraw: boolean;
      }
    | undefined;
  players: LeagueMatchupPlayerContribution[];
}): LeagueMatchupTeamSummary | null {
  if (!member) return null;

  return {
    id: member.id,
    teamName: member.teamName,
    teamLogoUrl: member.teamLogoUrl,
    ...teamLogoFramingFields(member),
    categoryWins: score?.categoryWins ?? 0,
    categoryLosses: score?.categoryLosses ?? 0,
    categoryDraws: score?.categoryDraws ?? 0,
    pointsFor: score?.pointsFor ?? 0,
    pointsAgainst: score?.pointsAgainst ?? 0,
    matchupWin: score?.matchupWin ?? false,
    matchupLoss: score?.matchupLoss ?? false,
    matchupDraw: score?.matchupDraw ?? false,
    players,
  };
}

const TEAM_SHEET_SLOT_ORDER: Record<string, number> = {
  DEF: 0,
  MID: 1,
  RUC: 2,
  FWD: 3,
  UTIL: 4,
  INTERCHANGE: 5,
};

export function buildPlayerContributions({
  lineup,
  categories,
  totalsByPlayerId,
  clubGames,
  rawTotalsByPlayerId,
  noLosersViews,
}: {
  lineup:
    | {
        players: Array<{
          playerId: string;
          slot: string;
          slotIndex: number;
          player: { name: string; position: string; club?: string | null };
        }>;
        autosubs?: AutosubRow[];
      }
    | undefined;
  categories: FantasyCategoryKey[];
  totalsByPlayerId: Map<string, CategoryTotals>;
  clubGames?: ReadonlyMap<string, PlayerGame>;
  rawTotalsByPlayerId?: Map<string, CategoryTotals>;
  noLosersViews?: Map<string, NoLosersPlayerView>;
}): LeagueMatchupPlayerContribution[] {
  const autosubs = autosubsByPlayerId(lineup);
  return (
    lineup?.players
      .filter((lineupPlayer) => lineupPlayer.slot !== 'BENCH')
      .map((lineupPlayer) => {
        const totals = totalsByPlayerId.get(lineupPlayer.playerId) ?? {};
        const noLosers = noLosersViews?.get(lineupPlayer.playerId);
        const autosub = autosubs.get(lineupPlayer.playerId);
        // BR-40: a halved or zeroed row also carries the raw line it was counted from.
        const rawTotals =
          noLosers?.status === 'COUNTED' && noLosers.multiplier !== 1
            ? rawTotalsByPlayerId?.get(lineupPlayer.playerId)
            : undefined;
        const categoryValues = categories.map((category) => {
          // A stat the provider did not report is null ("–"), not a real zero.
          const value = totals[category] ?? null;
          const rawValue = rawTotals ? (rawTotals[category] ?? null) : value;
          return {
            category,
            shortLabel:
              FANTASY_CATEGORIES[category]?.shortLabel ??
              FANTASY_CATEGORIES[category]?.abbrev ??
              category,
            value,
            ...(rawValue !== null && rawValue !== value ? { rawValue } : {}),
          };
        });

        return {
          playerId: lineupPlayer.playerId,
          name: lineupPlayer.player.name,
          position: lineupPlayer.player.position,
          slot: lineupPlayer.slot,
          slotIndex: lineupPlayer.slotIndex,
          ...playerGameFields(lineupPlayer.player.club, clubGames),
          total: sumCategoryTotals(totals, categories),
          hasStats: totalsByPlayerId.has(lineupPlayer.playerId),
          ...(noLosers ? { noLosers } : {}),
          ...(autosub ? { autosub } : {}),
          categories: categoryValues,
        };
      })
      .sort(
        (a, b) =>
          (TEAM_SHEET_SLOT_ORDER[a.slot] ?? 99) - (TEAM_SHEET_SLOT_ORDER[b.slot] ?? 99) ||
          a.slotIndex - b.slotIndex
      ) ?? []
  );
}

type MatchupCardLineup = {
  players: Array<{
    playerId: string;
    slot: string;
    slotIndex: number;
    player: { name: string; position: string; club?: string | null };
  }>;
  autosubs?: AutosubRow[];
};

interface AutosubRow {
  outgoingPlayerId: string;
  replacementPlayerId: string;
}

/** The substitution each player was part of. The saved lineup already has the two swapped. */
function autosubsByPlayerId(lineup: MatchupCardLineup | undefined): Map<string, PlayerAutosub> {
  const names = new Map(lineup?.players.map((row) => [row.playerId, row.player.name]));
  const subs = new Map<string, PlayerAutosub>();
  for (const { outgoingPlayerId, replacementPlayerId } of lineup?.autosubs ?? []) {
    const outgoing = names.get(outgoingPlayerId);
    const replacement = names.get(replacementPlayerId);
    if (!outgoing || !replacement) continue;
    subs.set(outgoingPlayerId, { came: 'OUT', otherPlayerName: replacement });
    subs.set(replacementPlayerId, { came: 'IN', otherPlayerName: outgoing });
  }
  return subs;
}

/** Null for a team with no lineup players once the round is under way: no values, not zeros. */
function aggregateCardLineupTotals(
  lineup: MatchupCardLineup | undefined,
  categories: FantasyCategoryKey[],
  totalsByPlayerId: Map<string, CategoryTotals>,
  roundStarted: boolean
): CategoryTotals | null {
  if (roundStarted && !lineup?.players.length) return null;
  return aggregateLineupCategoryTotals({
    categories,
    players:
      lineup?.players.map((player) => ({
        playerId: player.playerId,
        slot: player.slot as LeagueLineupSlot,
        totals: totalsByPlayerId.get(player.playerId) ?? {},
      })) ?? [],
  });
}

const roundToTenth = (value: number) => Math.round(value * 10) / 10;

function projectSideCategoryTotals({
  actualTotals,
  remainingPlayers,
  categories,
  totalsByPlayerId,
  seasonStatsByPlayerId,
}: {
  actualTotals: CategoryTotals | null;
  remainingPlayers: readonly LeagueMatchupPlayerContribution[];
  categories: readonly FantasyCategoryKey[];
  totalsByPlayerId: ReadonlyMap<string, CategoryTotals>;
  seasonStatsByPlayerId: ReadonlyMap<string, PlayerSeasonStatSource>;
}): CategoryTotals | null {
  if (!actualTotals && remainingPlayers.length === 0) return null;
  const projected: CategoryTotals = {};
  for (const category of categories) {
    const aggregation = categoryAggregation(category);
    if (aggregation.kind === 'ratio') {
      let numerator = actualTotals?.[aggregation.numerator] ?? 0;
      let denominator = actualTotals?.[aggregation.denominator] ?? 0;
      for (const player of remainingPlayers) {
        const source = seasonStatsByPlayerId.get(player.playerId);
        const totals = source ? readSeasonRatioTotals(source, category) : null;
        if (!totals || totals.games <= 0) continue;
        const avgNum = totals.numerator / totals.games;
        const avgDen = totals.denominator / totals.games;
        const liveDen = totalsByPlayerId.get(player.playerId)?.[aggregation.denominator] ?? 0;
        const remainingDen = Math.max(0, avgDen - liveDen);
        if (remainingDen > 0 && avgDen > 0) {
          numerator += remainingDen * (avgNum / avgDen);
          denominator += remainingDen;
        }
      }
      projected[aggregation.numerator] = roundToTenth(numerator);
      projected[aggregation.denominator] = roundToTenth(denominator);
      const ratioValue = pooledRatio({ numerator, denominator }, aggregation.scale);
      if (ratioValue !== null) projected[category] = roundToTenth(ratioValue);
      continue;
    }

    let total = actualTotals?.[category] ?? 0;
    for (const player of remainingPlayers) {
      const source = seasonStatsByPlayerId.get(player.playerId);
      const avg = source ? readPerGameValue(source, category) : null;
      if (avg === null) continue;
      const liveVal = totalsByPlayerId.get(player.playerId)?.[category] ?? 0;
      total += Math.max(0, avg - liveVal);
    }
    projected[category] = roundToTenth(total);
  }
  return projected;
}

function buildProvisionalProjection({
  categories,
  categoryDirections,
  scoringMode,
  homeActualTotals,
  awayActualTotals,
  homePlayers,
  awayPlayers,
  totalsByPlayerId,
  seasonStatsByPlayerId,
}: {
  categories: FantasyCategoryKey[];
  categoryDirections: ReturnType<typeof normalizeCategoryDirections>;
  scoringMode: LeagueScoringMode;
  homeActualTotals: CategoryTotals | null;
  awayActualTotals: CategoryTotals | null;
  homePlayers: readonly LeagueMatchupPlayerContribution[];
  awayPlayers: readonly LeagueMatchupPlayerContribution[];
  totalsByPlayerId: ReadonlyMap<string, CategoryTotals>;
  seasonStatsByPlayerId?: ReadonlyMap<string, PlayerSeasonStatSource>;
}): MatchupProvisionalProjection | undefined {
  if (!seasonStatsByPlayerId || seasonStatsByPlayerId.size === 0) return undefined;
  const homeRemaining = homePlayers.filter(isRemainingStarter);
  const awayRemaining = awayPlayers.filter(isRemainingStarter);
  const allRemaining = [...homeRemaining, ...awayRemaining];
  if (allRemaining.length === 0) return undefined;
  if (!allRemaining.some((player) => seasonStatsByPlayerId.has(player.playerId))) return undefined;

  const projectedScore = scoreHeadToHeadCategories({
    categories,
    categoryDirections,
    homeTotals: projectSideCategoryTotals({
      actualTotals: homeActualTotals,
      remainingPlayers: homeRemaining,
      categories,
      totalsByPlayerId,
      seasonStatsByPlayerId,
    }),
    awayTotals: projectSideCategoryTotals({
      actualTotals: awayActualTotals,
      remainingPlayers: awayRemaining,
      categories,
      totalsByPlayerId,
      seasonStatsByPlayerId,
    }),
    scoringMode,
  });

  return {
    homeCategoryWins: projectedScore.homeCategoryWins,
    awayCategoryWins: projectedScore.awayCategoryWins,
    drawnCategories: projectedScore.drawnCategories,
    homeRemainingStarters: homeRemaining.length,
    awayRemainingStarters: awayRemaining.length,
    categoryRows: buildCategoryRows({
      categories,
      categoryDirections,
      categoriesJson: projectedScore.categories,
    }),
  };
}

/**
 * Until a matchup is final, its card is scored from the same live stats as its player rows, so the
 * headline cannot claim every category is drawn while the rows show real numbers. The result is
 * provisional: autosubs and finalization can still change it. When live stats cannot be loaded the
 * stored state is shown as before.
 */
export function buildMatchupCard({
  matchup,
  categories,
  categoryDirections,
  scoringMode,
  lineupsByMemberId: savedLineupsByMemberId,
  totalsByPlayerId: rawTotalsByPlayerId,
  liveRound,
  clubGames,
  seasonStatsByPlayerId,
  noLosers,
  noLosersStored,
  noLosersFormat = false,
}: {
  matchup: Awaited<ReturnType<typeof prisma.leagueMatchup.findMany>>[number] & {
    homeMember: MatchupMemberRow | null;
    awayMember: MatchupMemberRow | null;
    byeMember: MatchupMemberRow | null;
    scores: Array<{
      memberId: string;
      categoriesJson: unknown;
      categoryWins: number;
      categoryLosses: number;
      categoryDraws: number;
      pointsFor: number;
      pointsAgainst: number;
      matchupWin: boolean;
      matchupLoss: boolean;
      matchupDraw: boolean;
    }>;
  };
  categories: FantasyCategoryKey[];
  categoryDirections: ReturnType<typeof normalizeCategoryDirections>;
  scoringMode: LeagueScoringMode;
  lineupsByMemberId: Map<string, MatchupCardLineup>;
  totalsByPlayerId: Map<string, CategoryTotals>;
  /** Whether the round's live stats loaded, and whether any AFL game in it has started. */
  liveRound: { available: boolean; started: boolean };
  /** Each club's AFL game this round, from `gamesByClub`. */
  clubGames?: ReadonlyMap<string, PlayerGame>;
  /** Prior-season per-player stat sources, used for LIVE provisional projected finishes. */
  seasonStatsByPlayerId?: ReadonlyMap<string, PlayerSeasonStatSource>;
  /** No Losers leagues only: the round's stored results (BR-20: nothing is guessed). */
  noLosers?: NoLosersRoundContext;
  /** No Losers leagues only: this matchup's stored per-player rows (BR-21), shown once FINAL. */
  noLosersStored?: readonly StoredNoLosersPlayerScore[];
  /** True in a No Losers league: the card carries club counts for the strip (BR-41). */
  noLosersFormat?: boolean;
}): LeagueMatchupCard {
  const homeScore = matchup.scores.find((score) => score.memberId === matchup.homeMemberId);
  const awayScore = matchup.scores.find((score) => score.memberId === matchup.awayMemberId);
  // A forfeit stands only once the matchup is final; until then the team may still add players.
  const forfeit =
    matchup.status === 'FINAL' ? readStoredForfeit(homeScore?.categoriesJson) : undefined;
  const lineupsByMemberId = withoutForfeitingTeams(matchup, forfeit, savedLineupsByMemberId);
  // A FINAL card shows the breakdown it was scored with, not a recomputation (#1296, NFR-5).
  const { totalsByPlayerId, noLosersViews, waitingOnResults } =
    matchup.status === 'FINAL' && noLosersStored?.length
      ? applyStoredNoLosersToCard(noLosersStored, rawTotalsByPlayerId)
      : applyNoLosersToCard({
          context: noLosers,
          lineups: cardLineups([matchup.homeMemberId, matchup.awayMemberId], lineupsByMemberId),
          totalsByPlayerId: rawTotalsByPlayerId,
        });
  const storedRawTotals =
    matchup.status === 'FINAL' && noLosersStored?.length
      ? storedRawTotalsByPlayerId(noLosersStored, rawTotalsByPlayerId)
      : rawTotalsByPlayerId;
  const homeActualTotals =
    matchup.status !== 'FINAL' &&
    matchup.homeMemberId &&
    matchup.awayMemberId &&
    liveRound.available
      ? aggregateCardLineupTotals(
          lineupsByMemberId.get(matchup.homeMemberId),
          categories,
          totalsByPlayerId,
          liveRound.started
        )
      : null;
  const awayActualTotals =
    matchup.status !== 'FINAL' &&
    matchup.homeMemberId &&
    matchup.awayMemberId &&
    liveRound.available
      ? aggregateCardLineupTotals(
          lineupsByMemberId.get(matchup.awayMemberId),
          categories,
          totalsByPlayerId,
          liveRound.started
        )
      : null;
  const provisionalResult =
    matchup.status !== 'FINAL' &&
    matchup.homeMemberId &&
    matchup.awayMemberId &&
    liveRound.available
      ? scoreHeadToHeadCategories({
          categories,
          categoryDirections,
          homeTotals: homeActualTotals,
          awayTotals: awayActualTotals,
          scoringMode,
        })
      : null;
  const sidePlayers = (memberId: string | null) =>
    buildSidePlayers({
      memberId,
      lineupsByMemberId,
      categories,
      totalsByPlayerId,
      clubGames,
      rawTotalsByPlayerId: storedRawTotals,
      noLosersViews,
    });
  const homePlayers = sidePlayers(matchup.homeMemberId);
  const awayPlayers = sidePlayers(matchup.awayMemberId);
  const cardStatus = provisionalResult
    ? liveRound.started
      ? 'LIVE'
      : 'SCHEDULED'
    : matchup.status;
  const provisionalProjection =
    cardStatus === 'LIVE' && provisionalResult !== null
      ? buildProvisionalProjection({
          categories,
          categoryDirections,
          scoringMode,
          homeActualTotals,
          awayActualTotals,
          homePlayers,
          awayPlayers,
          totalsByPlayerId,
          seasonStatsByPlayerId,
        })
      : undefined;

  return {
    id: matchup.id,
    round: matchup.round,
    phase: matchup.phase,
    bracketKey: matchup.bracketKey ?? null,
    status: cardStatus,
    provisional: provisionalResult !== null && liveRound.started,
    startsAt: toIsoString(matchup.startsAt),
    endsAt: toIsoString(matchup.endsAt),
    finalizedAt: toIsoString(matchup.finalizedAt),
    winnerMemberId: matchup.winnerMemberId,
    ...(forfeit ? { forfeit } : {}),
    homeMember: buildTeamSummary({
      member: matchup.homeMember,
      score: homeScore,
      players: homePlayers,
    }),
    awayMember: buildTeamSummary({
      member: matchup.awayMember,
      score: awayScore,
      players: awayPlayers,
    }),
    byeMember: matchup.byeMember
      ? {
          id: matchup.byeMember.id,
          teamName: matchup.byeMember.teamName,
          teamLogoUrl: matchup.byeMember.teamLogoUrl,
          ...teamLogoFramingFields(matchup.byeMember),
        }
      : null,
    homeCategoryWins: provisionalResult?.homeCategoryWins ?? matchup.homeCategoryWins,
    awayCategoryWins: provisionalResult?.awayCategoryWins ?? matchup.awayCategoryWins,
    drawnCategories: provisionalResult?.drawnCategories ?? matchup.drawnCategories,
    categoryRows: buildCategoryRows({
      categories,
      categoryDirections,
      categoriesJson: provisionalResult?.categories ?? homeScore?.categoriesJson,
    }),
    ...(provisionalProjection ? { provisionalProjection } : {}),
    ...noLosersWaitingFields(waitingOnResults, matchup.status),
    ...(noLosersFormat
      ? {
          noLosersClubCounts: countCountedPlayersByClub(
            lineupPlayersOf(matchup.homeMemberId, lineupsByMemberId),
            lineupPlayersOf(matchup.awayMemberId, lineupsByMemberId)
          ),
        }
      : {}),
  };
}

/**
 * The lineups a card shows. A team that forfeited has none on it, and neither has a finalist that has
 * left the league, because it will forfeit: a saved lineup would show a score that does not count.
 */
function withoutForfeitingTeams(
  matchup: {
    phase: string;
    status: string;
    homeMember: MatchupMemberRow | null;
    awayMember: MatchupMemberRow | null;
  },
  forfeit: ForfeitSide | undefined,
  lineupsByMemberId: Map<string, MatchupCardLineup>
): Map<string, MatchupCardLineup> {
  const { homeMember, awayMember } = matchup;
  const willForfeit = (member: MatchupMemberRow | null) =>
    matchup.phase === 'FINALS' && matchup.status !== 'FINAL' && member?.isActive === false;
  const hidden = [
    ...(forfeit === 'home' || forfeit === 'both' || willForfeit(homeMember)
      ? [homeMember?.id]
      : []),
    ...(forfeit === 'away' || forfeit === 'both' || willForfeit(awayMember)
      ? [awayMember?.id]
      : []),
  ];
  if (hidden.length === 0) return lineupsByMemberId;
  return new Map([...lineupsByMemberId].filter(([memberId]) => !hidden.includes(memberId)));
}

function lineupPlayersOf(
  memberId: string | null,
  lineupsByMemberId: Map<string, MatchupCardLineup>
): Array<{ slot: string; club?: string | null }> {
  const lineup = memberId ? lineupsByMemberId.get(memberId) : undefined;
  return lineup?.players.map((player) => ({ slot: player.slot, club: player.player.club })) ?? [];
}

/** BR-21: a FINAL card's counted totals and result views, read from its stored per-player rows. */
function applyStoredNoLosersToCard(
  rows: readonly StoredNoLosersPlayerScore[],
  totalsByPlayerId: Map<string, CategoryTotals>
): {
  totalsByPlayerId: Map<string, CategoryTotals>;
  noLosersViews: Map<string, NoLosersPlayerView>;
  waitingOnResults?: string[];
} {
  const counted = new Map(totalsByPlayerId);
  const views = new Map<string, NoLosersPlayerView>();
  for (const row of rows) {
    if (row.outcome === 'NO_STAT_ROW') continue;
    counted.set(row.playerId, readStoredTotals(row.countedTotalsJson));
    const view = storedNoLosersPlayerView(row);
    if (view) views.set(row.playerId, view);
  }
  return { totalsByPlayerId: counted, noLosersViews: views };
}

function storedRawTotalsByPlayerId(
  rows: readonly StoredNoLosersPlayerScore[],
  totalsByPlayerId: Map<string, CategoryTotals>
): Map<string, CategoryTotals> {
  const raw = new Map(totalsByPlayerId);
  for (const row of rows) {
    if (row.outcome !== 'NO_STAT_ROW') raw.set(row.playerId, readStoredTotals(row.rawTotalsJson));
  }
  return raw;
}

function readStoredTotals(value: unknown): CategoryTotals {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, number] =>
        typeof entry[1] === 'number' && Number.isFinite(entry[1])
    )
  ) as CategoryTotals;
}

function cardLineups(
  memberIds: ReadonlyArray<string | null>,
  lineupsByMemberId: Map<string, MatchupCardLineup>
): MatchupCardLineup[] {
  return memberIds.flatMap((memberId) => {
    const lineup = memberId ? lineupsByMemberId.get(memberId) : undefined;
    return lineup ? [lineup] : [];
  });
}

function buildSidePlayers({
  memberId,
  lineupsByMemberId,
  ...input
}: {
  memberId: string | null;
  lineupsByMemberId: Map<string, MatchupCardLineup>;
  categories: FantasyCategoryKey[];
  totalsByPlayerId: Map<string, CategoryTotals>;
  clubGames?: ReadonlyMap<string, PlayerGame>;
  rawTotalsByPlayerId?: Map<string, CategoryTotals>;
  noLosersViews?: Map<string, NoLosersPlayerView>;
}): LeagueMatchupPlayerContribution[] {
  return memberId
    ? buildPlayerContributions({ lineup: lineupsByMemberId.get(memberId), ...input })
    : [];
}

/** A No Losers card that is not final says which results it is waiting on. */
function noLosersWaitingFields(
  waitingOnResults: string[] | undefined,
  status: string
): { waitingOnResults?: string[] } {
  return waitingOnResults && status !== 'FINAL' ? { waitingOnResults } : {};
}

/**
 * BR-20: a No Losers card's player rows and provisional totals. A player whose game has a stored
 * result shows counted totals and his multiplier; one whose result is not stored yet shows raw
 * stats marked pending. Players without a stat row stay absent, as in every league (#1270).
 */
function applyNoLosersToCard({
  context,
  lineups,
  totalsByPlayerId,
}: {
  /** Absent outside No Losers leagues: the card's raw totals pass through unchanged. */
  context: NoLosersRoundContext | undefined;
  lineups: readonly MatchupCardLineup[];
  totalsByPlayerId: Map<string, CategoryTotals>;
}): {
  totalsByPlayerId: Map<string, CategoryTotals>;
  noLosersViews?: Map<string, NoLosersPlayerView>;
  waitingOnResults?: string[];
} {
  if (!context) return { totalsByPlayerId };
  const counted = new Map(totalsByPlayerId);
  const views = new Map<string, NoLosersPlayerView>();
  const scored = lineups.flatMap((lineup) => {
    const score = scoreNoLosersLineup(
      lineup.players.map((player) => ({
        playerId: player.playerId,
        slot: player.slot as LeagueLineupSlot,
        totals: totalsByPlayerId.get(player.playerId) ?? {},
      })),
      context
    );
    for (const player of score.players) {
      if (totalsByPlayerId.has(player.playerId)) counted.set(player.playerId, player.totals);
    }
    for (const player of score.rule.players) {
      const view = noLosersPlayerView(player);
      if (view) views.set(player.playerId, view);
    }
    return score.rule.players;
  });
  return {
    totalsByPlayerId: counted,
    noLosersViews: views,
    waitingOnResults: noLosersWaitingOn(context, scored),
  };
}

export function toMatchupStatusFromRoundStatus(
  status: Pick<NormalizedRoundMatchStatus, 'anyLive' | 'allFinal'>
): 'SCHEDULED' | 'LIVE' | 'FINAL' {
  if (status.allFinal) return 'FINAL' as const;
  if (status.anyLive) return 'LIVE' as const;
  return 'SCHEDULED' as const;
}

/**
 * A round is final only when every matchup with two teams has been scored. A matchup left unscored
 * (a team that has players but no lineup) keeps the round open, so it cannot drop out of the
 * standings for good. A team with nobody to field forfeits instead (`loadRoundForfeits`).
 */
export function resolveRecalculatedMatchupStatus({
  finalize,
  unresolvedMatchups,
  roundStatus,
}: {
  finalize: boolean;
  unresolvedMatchups: number;
  roundStatus: Pick<NormalizedRoundMatchStatus, 'anyLive' | 'allFinal'>;
}): 'SCHEDULED' | 'LIVE' | 'FINAL' {
  if (unresolvedMatchups === 0 && (finalize || roundStatus.allFinal)) return 'FINAL' as const;
  return toMatchupStatusFromRoundStatus({ anyLive: roundStatus.anyLive, allFinal: false });
}

export function resolveAflRoundForScoring({
  fixtureVersion,
  fantasyRound,
  competitionRoundAflRound,
}: {
  fixtureVersion: number;
  fantasyRound: number;
  competitionRoundAflRound: number | null;
}): number | null {
  return fixtureVersion === 0 ? fantasyRound : competitionRoundAflRound;
}

function normalizeLeagueCategories(value: unknown): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(value, REAL_DATA_NINE_CATEGORY_PRESET);
}

export function resolveRoundPlayerAvailability({
  stats,
  matches,
  expectedPlayers,
  statlyPlayerIds = new Set(),
}: {
  stats: readonly NormalizedLiveStatRow[];
  matches: readonly RawRoundMatch[];
  expectedPlayers: readonly { playerId: string; club: string | null }[];
  /** Stat row player ids known to be Statly players; proves a club's team sheet is mapped. */
  statlyPlayerIds?: ReadonlySet<string>;
}): {
  totalsByPlayerId: Map<string, CategoryTotals>;
  nonPlayingReasonByPlayerId: Map<string, 'DID_NOT_PLAY' | 'CLUB_BYE'>;
} {
  const totalsByPlayerId = new Map<string, CategoryTotals>();
  const nonPlayingReasonByPlayerId = new Map<string, 'DID_NOT_PLAY' | 'CLUB_BYE'>();

  for (const stat of stats) {
    totalsByPlayerId.set(stat.playerId, stat.totals);
    if (stat.confirmedDidNotPlay) {
      nonPlayingReasonByPlayerId.set(stat.playerId, 'DID_NOT_PLAY');
    }
  }

  const confirmedByeClubs = new Set(
    matches.flatMap((match) =>
      Array.isArray(match.confirmed_bye_teams)
        ? match.confirmed_bye_teams.flatMap((club) =>
            typeof club === 'string' && club.trim() ? [getTeamName(club)] : []
          )
        : []
    )
  );
  for (const player of expectedPlayers) {
    if (
      !totalsByPlayerId.has(player.playerId) &&
      player.club &&
      confirmedByeClubs.has(getTeamName(player.club))
    ) {
      totalsByPlayerId.set(player.playerId, {});
      nonPlayingReasonByPlayerId.set(player.playerId, 'CLUB_BYE');
    }
  }
  for (const playerId of inferUnselectedDidNotPlay({
    stats,
    matches,
    players: expectedPlayers.filter((player) => !totalsByPlayerId.has(player.playerId)),
    statlyPlayerIds,
  })) {
    totalsByPlayerId.set(playerId, {});
    nonPlayingReasonByPlayerId.set(playerId, 'DID_NOT_PLAY');
  }

  return { totalsByPlayerId, nonPlayingReasonByPlayerId };
}

/**
 * The ETL keys stats by its Footywire player id, and live stats by the AFL's. Only a reviewed
 * `footywire` or `afl` identity link turns that id into a Statly player id; unlinked rows keep the
 * source's id, so they reach no Statly player and are reported for review
 * (docs/runbooks/player-identity.md), never matched by name here.
 */
function linkEtlStatsToPlayers(
  rows: readonly NormalizedLiveStatRow[],
  playerIdByEtlId: ReadonlyMap<string, string>,
  season: number,
  round: number
): NormalizedLiveStatRow[] {
  const unlinked = rows.filter((row) => !playerIdByEtlId.has(row.playerId));
  if (unlinked.length > 0) {
    logger.warn('ETL player stats without a reviewed identity link', {
      season,
      round,
      unlinkedCount: unlinked.length,
    });
  }
  return rows.map((row) => ({
    ...row,
    playerId: playerIdByEtlId.get(row.playerId) ?? row.playerId,
  }));
}

export interface LivePlayerTotalsForRound {
  available: boolean;
  /** The round's stats or games could not be read, so nothing here is a score. */
  readFailed: boolean;
  missingPlayerIds: string[];
  totalsByPlayerId: Map<string, CategoryTotals>;
  nonPlayingReasonByPlayerId: Map<string, 'DID_NOT_PLAY' | 'CLUB_BYE'>;
  roundStatus: NormalizedRoundMatchStatus;
  statRows: NormalizedLiveStatRow[];
  rawMatches: RawRoundMatch[];
}

export async function loadLivePlayerTotalsForRound(
  season: number,
  round: number,
  expectedPlayers: readonly { playerId: string; club: string | null }[] = [],
  /** The league's scoring categories: a row lacking a stat one is computed from counts as missing. */
  categories: readonly FantasyCategoryKey[] = [],
  /** Adds the AFL's in-play numbers. For pages only: nothing is scored from them. */
  { includeLive = false }: { includeLive?: boolean } = {}
): Promise<LivePlayerTotalsForRound> {
  const { statsResult, matchesResult, playerIdByEtlId } = await readWithRoundEtlDataCache(
    season,
    round,
    () => loadReusedRoundEtlData(season, round)
  );
  const finalStats = statsResult.ok ? statsResult.stats : [];
  const matches = matchesResult.ok ? matchesResult.matches : [];
  const live = includeLive ? await readLiveRoundStats(matches, finalStats) : NO_LIVE_STATS;
  const rawMatches = startedByLiveStats(matches as unknown as RawRoundMatch[], live);
  const normalizedStats = linkEtlStatsToPlayers(
    normalizeLiveStatRows(
      [...finalStats, ...live.stats] as unknown as RawLiveStatRow[],
      rawMatches
    ).filter((row) => row.round === round),
    new Map([...playerIdByEtlId, ...live.playerIdByAflId]),
    season,
    round
  );
  const { totalsByPlayerId, nonPlayingReasonByPlayerId } = resolveRoundPlayerAvailability({
    stats: normalizedStats,
    matches: rawMatches,
    expectedPlayers,
    statlyPlayerIds: await loadTeamSheetStatlyPlayerIds({
      stats: normalizedStats,
      matches: rawMatches,
      players: expectedPlayers,
    }),
  });

  // An unreported stat is unavailable, never 0: a player who played but whose row lacks a stat one
  // of the league's categories is computed from (for DE%, effective disposals and disposals) holds
  // the round unscored, like a player with no row at all.
  const incompletePlayerIds = new Set(
    normalizedStats
      .filter(
        (row) =>
          !row.confirmedDidNotPlay &&
          categories
            .flatMap(categoryStatInputs)
            .some((key) => row.unreportedCategories.includes(key))
      )
      .map((row) => row.playerId)
  );
  const missingPlayerIds = [...new Set(expectedPlayers.map((player) => player.playerId))].filter(
    (playerId) => !totalsByPlayerId.has(playerId) || incompletePlayerIds.has(playerId)
  );
  const available = statsResult.ok && matchesResult.ok && missingPlayerIds.length === 0;

  return {
    available,
    readFailed: !statsResult.ok || !matchesResult.ok,
    missingPlayerIds,
    totalsByPlayerId,
    nonPlayingReasonByPlayerId,
    roundStatus: normalizeRoundMatchStatus(rawMatches),
    statRows: normalizedStats,
    rawMatches,
  };
}

async function loadLeagueCompetitionSettings(leagueId: string) {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    include: { settings: true },
  });

  if (!league?.settings) return null;

  const categories = normalizeLeagueCategories(league.categoriesJson);
  const fixtureGenerationMode: 'AUTOMATIC' | 'MANUAL' =
    league.settings.fixtureGenerationMode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC';
  return {
    league,
    categories,
    scoringMode: league.settings.scoringMode as LeagueScoringMode,
    leagueFormat: league.settings.leagueFormat,
    fixtureGenerationMode,
    lineupSlots: normalizeLineupSlots(league.settings.lineupSlotsJson),
    categoryDirections: normalizeCategoryDirections(
      categories,
      league.settings.categoryDirectionsJson
    ),
    competitionStatus: league.settings.competitionStatus,
    competitionRules: normalizeCompetitionRules(
      league.settings.competitionRulesJson,
      categories[0] ?? 'goals'
    ),
  };
}

export { resolveCurrentCompetitionRound };

const noRoundStatus = (): NormalizedRoundMatchStatus => ({
  earliestStartAt: null,
  latestEndAt: null,
  anyLive: false,
  allFinal: false,
  hasUnavailableStatus: true,
  matches: [],
});

/** A round with no AFL round behind it has no stats or games to show. */
const NO_LIVE_TOTALS: LivePlayerTotalsForRound = {
  available: false,
  readFailed: false,
  missingPlayerIds: [],
  totalsByPlayerId: new Map(),
  nonPlayingReasonByPlayerId: new Map(),
  statRows: [],
  rawMatches: [],
  roundStatus: noRoundStatus(),
};

export async function loadLeagueMatchupReadModel({
  leagueId,
  userId,
  round,
  matchupId,
  canManage,
  includeProjection = false,
}: {
  leagueId: string;
  userId: string;
  round?: number;
  /** Another of the round's matchups to open; ignored when it is not in the round. */
  matchupId?: string;
  canManage: boolean;
  /** Adds the live matchup's projected finish, which costs reads of the players' season stats. */
  includeProjection?: boolean;
}): Promise<LeagueMatchupReadModel | null> {
  const [settings, viewerMember, activeSeasonRounds] = await Promise.all([
    loadLeagueCompetitionSettings(leagueId),
    prisma.leagueMember.findFirst({
      where: { leagueId, userId },
      select: { id: true },
      orderBy: { joinedAt: 'asc' },
    }),
    prisma.leagueCompetitionRound.findMany({
      where: activeSeasonRoundWhere(leagueId),
      orderBy: { round: 'asc' },
      include: { season: { select: { year: true } } },
    }),
  ]);
  if (!settings || !viewerMember) return null;

  // The current fixture is the active season's: a new season's league in SETUP has none, so last
  // season's rounds and matchups never show as this season's.
  const currentFixture = {
    leagueId,
    seasonId: activeSeasonIdOf(settings.league),
    fixtureVersion: settings.league.settings.competitionRulesVersion,
  };
  const competitionRounds =
    settings.competitionStatus === 'SETUP'
      ? []
      : activeSeasonRounds.filter(
          ({ seasonId, fixtureVersion }) =>
            seasonId === currentFixture.seasonId && fixtureVersion === currentFixture.fixtureVersion
        );
  const availableRounds = competitionRounds.map((competitionRound) => competitionRound.round);
  const resolvedRound = resolveCurrentCompetitionRound(competitionRounds);
  const activeRound =
    round && availableRounds.includes(round) ? round : (resolvedRound?.round ?? 1);
  const activeCompetitionRound =
    competitionRounds.find((competitionRound) => competitionRound.round === activeRound) ?? null;
  const roundSeason = activeCompetitionRound?.season?.year ?? new Date().getFullYear();
  const aflRound = activeCompetitionRound?.aflRound ?? null;
  const [
    roundMatchups,
    persistedStandings,
    tieBreakCategoryTotalByMemberId,
    members,
    liveTotals,
    roundLineups,
    roundAflResults,
  ] = await Promise.all([
    prisma.leagueMatchup.findMany({
      where: { AND: [currentFixtureMatchupWhere(currentFixture), { round: activeRound }] },
      orderBy: [{ createdAt: 'asc' }],
      include: {
        homeMember: { select: MATCHUP_MEMBER_SELECT },
        awayMember: { select: MATCHUP_MEMBER_SELECT },
        byeMember: { select: MATCHUP_MEMBER_SELECT },
        scores: true,
      },
    }),
    prisma.leagueStanding.findMany({
      where: { leagueId, seasonId: activeSeasonIdOf(settings.league) },
      orderBy: [{ wins: 'desc' }, { categoryWins: 'desc' }],
    }),
    loadFinalizedCategoryTotals(prisma, [
      { ...currentFixture, category: settings.competitionRules.standingsTieBreakCategory },
    ]),
    prisma.leagueMember.findMany({
      // Removed managers keep their rows but no longer have a team on the ladder.
      where: { leagueId, isActive: true },
      select: {
        id: true,
        teamName: true,
        teamLogoUrl: true,
        ...TEAM_SYMBOL_FRAMING_SELECT,
        draftSlot: true,
      },
    }),
    aflRound
      ? loadLivePlayerTotalsForRound(roundSeason, aflRound, [], [], { includeLive: true })
      : NO_LIVE_TOTALS,
    prisma.leagueLineup.findMany({
      where: { leagueId, seasonId: activeSeasonIdOf(settings.league), round: activeRound },
      include: {
        players: {
          include: { player: true },
          orderBy: [{ slot: 'asc' }, { slotIndex: 'asc' }],
        },
        autosubs: {
          select: { outgoingPlayerId: true, replacementPlayerId: true },
          orderBy: { resolvedAt: 'asc' },
        },
      },
    }),
    aflRound ? loadRoundAflResults(roundSeason, aflRound) : [],
  ]);
  // Until a matchup is final its stored score is still 0-0, so a failed stats read must not fall back
  // to it: the request fails, and the page keeps the last score it had.
  if (
    liveTotals.readFailed &&
    roundMatchups.some((matchup) => matchup.status !== 'FINAL' && !matchup.byeMemberId)
  ) {
    throw new Error(`AFL stats for ${roundSeason} round ${aflRound} could not be read`);
  }
  const isViewerMatchup = (matchup: (typeof roundMatchups)[number]) =>
    [matchup.homeMemberId, matchup.awayMemberId, matchup.byeMemberId].includes(viewerMember.id);
  const requestedMatchup = roundMatchups.find(
    (matchup) => matchup.id === matchupId && matchup.homeMember && matchup.awayMember
  );
  const matchups = requestedMatchup ? [requestedMatchup] : roundMatchups.filter(isViewerMatchup);
  const visibleMemberIds = new Set(
    roundMatchups.flatMap((matchup) => [matchup.homeMemberId, matchup.awayMemberId])
  );
  const lineups = roundLineups.filter((lineup) => visibleMemberIds.has(lineup.memberId));
  // `Player.club` is his club today. A round he has a stat row for is shown at the club on that row.
  const clubInRound = new Map(
    liveTotals.statRows.flatMap((row: NormalizedLiveStatRow) =>
      row.team ? [[row.playerId, row.team] as const] : []
    )
  );
  const lineupsByMemberId = new Map(
    lineups.map((lineup) => [
      lineup.memberId,
      {
        ...lineup,
        players: lineup.players.map((row) => ({
          ...row,
          player: { ...row.player, club: clubInRound.get(row.playerId) ?? row.player.club },
        })),
      },
    ])
  );
  const noLosersReadModel = await loadNoLosersReadModel({
    leagueFormat: settings.leagueFormat,
    season: roundSeason,
    aflRound,
    aflResults: roundAflResults,
    liveTotals,
    matchups,
  });
  const clubGames = gamesByClub(
    buildNoLosersClubStrip({
      matches: liveTotals.rawMatches,
      results: roundAflResults,
      // Footywire posts stats only after the siren, so its stat row proves the game is over.
      finishedMatchUids: new Set(
        liveTotals.statRows.flatMap((row: NormalizedLiveStatRow) =>
          row.matchId && !row.live ? [row.matchId] : []
        )
      ),
    }),
    liveTotals.rawMatches
  );
  const liveStatRows = liveTotals.statRows.filter((row: NormalizedLiveStatRow) => row.live);
  const liveRoundStarted = liveTotals.roundStatus.matches.some(
    (match) => match.status === 'live' || match.status === 'final'
  );
  const seasonStatsByPlayerId = new Map<string, PlayerSeasonStatSource>();
  if (includeProjection && liveTotals.available && liveRoundStarted) {
    const remainingStarterIds = [
      ...new Set(
        matchups
          .filter(
            (matchup) => matchup.status !== 'FINAL' && matchup.homeMemberId && matchup.awayMemberId
          )
          .flatMap((matchup) => [matchup.homeMemberId, matchup.awayMemberId])
          .flatMap((memberId) => (memberId ? (lineupsByMemberId.get(memberId)?.players ?? []) : []))
          .filter((row) =>
            isRemainingStarter({
              slot: row.slot,
              ...playerGameFields(row.player.club, clubGames),
            })
          )
          .map((row) => row.playerId)
      ),
    ];
    if (remainingStarterIds.length > 0) {
      const statPlayers = await listLatestSeasonStatPlayers(remainingStarterIds).catch(() => []);
      for (const player of statPlayers) {
        const source = player.statsSeason
          ? player.statsBySeason?.[String(player.statsSeason)]
          : undefined;
        if (source) seasonStatsByPlayerId.set(player.id, source);
      }
    }
  }
  const cardOf = (matchup: (typeof roundMatchups)[number], withProjection = false) =>
    buildMatchupCard({
      matchup,
      categories: settings.categories,
      categoryDirections: settings.categoryDirections,
      scoringMode: settings.scoringMode,
      lineupsByMemberId,
      totalsByPlayerId: liveTotals.totalsByPlayerId,
      liveRound: {
        available: liveTotals.available,
        started: liveRoundStarted,
      },
      clubGames,
      ...(withProjection ? { seasonStatsByPlayerId } : {}),
      ...noLosersReadModel.cardFields(matchup.id),
    });
  const nextLineupLock = resolveNextLineupLock(settings.competitionRules, competitionRounds);
  const viewerBye = roundMatchups.find((matchup) => matchup.byeMemberId === viewerMember.id);

  return {
    leagueId,
    round: activeRound,
    competitionStatus: settings.competitionStatus,
    scoringMode: settings.scoringMode,
    fixtureGenerationMode: settings.fixtureGenerationMode,
    categories: settings.categories,
    lineupSlots: settings.lineupSlots,
    categoryDirections: settings.categoryDirections,
    availableRounds,
    roundContext: activeCompetitionRound
      ? {
          round: activeCompetitionRound.round,
          aflRound: activeCompetitionRound.aflRound,
          phase: activeCompetitionRound.phase,
          status: activeCompetitionRound.status,
          startsAt: toIsoString(activeCompetitionRound.startsAt),
          endsAt: toIsoString(activeCompetitionRound.endsAt),
          fallbackLockAt: toIsoString(activeCompetitionRound.fallbackLockAt),
        }
      : null,
    nextLineupLock: nextLineupLock && {
      ...nextLineupLock,
      at: nextLineupLock.at.toISOString(),
    },
    statsUpdatedAt: toIsoString(
      newestStatRead(liveStatRows.length > 0 ? liveStatRows : liveTotals.statRows)
    ),
    liveStats: liveStatRows.length > 0,
    matchups: matchups.map((matchup) => cardOf(matchup, true)),
    leagueMatchups: roundMatchups
      .flatMap((matchup) => summarizeMatchup(cardOf(matchup), isViewerMatchup(matchup)))
      .sort((a, b) => Number(b.isViewer) - Number(a.isViewer)),
    ...(viewerBye?.byeMember
      ? {
          viewerBye: {
            id: viewerBye.id,
            teamName: viewerBye.byeMember.teamName,
            teamLogoUrl: viewerBye.byeMember.teamLogoUrl,
            ...teamLogoFramingFields(viewerBye.byeMember),
          },
        }
      : {}),
    ...noLosersReadModel.roundFields,
    standings: buildLeagueStandings({
      members,
      standings: persistedStandings,
      tieBreakCategoryTotalByMemberId,
      tieBreakDirection:
        settings.categoryDirections[settings.competitionRules.standingsTieBreakCategory],
    }),
    permissions: { canManage },
  };
}

function newestStatRead(rows: readonly NormalizedLiveStatRow[]): Date | null {
  return rows.reduce<Date | null>(
    (newest, { lastSeenAt }) =>
      lastSeenAt && (!newest || lastSeenAt > newest) ? lastSeenAt : newest,
    null
  );
}

/** A card's scoreboard line, from the same score as the card; none for a bye or an unfilled final. */
function summarizeMatchup(card: LeagueMatchupCard, isViewer: boolean): LeagueMatchupSummary[] {
  if (!card.homeMember || !card.awayMember) return [];
  const team = (member: LeagueMatchupTeamSummary, categoryWins: number) => ({
    id: member.id,
    teamName: member.teamName,
    teamLogoUrl: member.teamLogoUrl,
    ...(member.teamLogoFraming ? { teamLogoFraming: member.teamLogoFraming } : {}),
    categoryWins,
  });
  return [
    {
      id: card.id,
      status: card.status,
      isViewer,
      home: team(card.homeMember, card.homeCategoryWins),
      away: team(card.awayMember, card.awayCategoryWins),
    },
  ];
}

/**
 * Everything a No Losers league adds to the matchup read model (#1294, #1296): the live results
 * context, each FINAL card's stored rows, and the round's club strip. Other formats get nothing.
 */
async function loadNoLosersReadModel({
  leagueFormat,
  season,
  aflRound,
  aflResults,
  liveTotals,
  matchups,
}: {
  leagueFormat: string;
  season: number;
  aflRound: number | null;
  /** The AFL round's stored results. */
  aflResults: readonly StoredAflMatchResult[];
  liveTotals: {
    available: boolean;
    statRows: Parameters<typeof loadNoLosersRoundContext>[0]['statRows'];
    rawMatches: Parameters<typeof buildNoLosersClubStrip>[0]['matches'];
  };
  matchups: ReadonlyArray<{ id: string; status: string }>;
}): Promise<{
  cardFields: (matchupId: string) => {
    noLosers?: NoLosersRoundContext;
    noLosersFormat?: boolean;
    noLosersStored?: StoredNoLosersPlayerScore[];
  };
  roundFields: { noLosersRound?: { games: NoLosersStripGame[] } };
}> {
  if (leagueFormat !== 'NO_LOSERS') return { cardFields: () => ({}), roundFields: {} };
  const context =
    liveTotals.available && aflRound
      ? await loadNoLosersRoundContext({
          season,
          statRows: liveTotals.statRows,
          matches: liveTotals.rawMatches,
        })
      : undefined;
  const screens = await loadNoLosersScreenData({
    aflResults,
    finalMatchupIds: matchups
      .filter((matchup) => matchup.status === 'FINAL')
      .map((matchup) => matchup.id),
    rawMatches: liveTotals.rawMatches,
    context,
  });
  return {
    cardFields: (matchupId) => ({
      noLosers: context,
      noLosersFormat: true,
      noLosersStored: screens.storedRowsByMatchupId.get(matchupId),
    }),
    roundFields: { noLosersRound: { games: screens.games } },
  };
}

/**
 * No Losers screens (#1296): the round's club-result strip and each FINAL matchup's stored
 * per-player breakdown. Results come from `AflMatchResult` for the AFL round, joined with the
 * live context's results so a game named by a stat row is never left out.
 */
async function loadNoLosersScreenData({
  aflResults,
  finalMatchupIds,
  rawMatches,
  context,
}: {
  aflResults: readonly StoredAflMatchResult[];
  finalMatchupIds: string[];
  rawMatches: Parameters<typeof buildNoLosersClubStrip>[0]['matches'];
  context: NoLosersRoundContext | undefined;
}): Promise<{
  games: NoLosersStripGame[];
  storedRowsByMatchupId: Map<string, StoredNoLosersPlayerScore[]>;
}> {
  const storedRows = finalMatchupIds.length
    ? await prisma.leagueMatchupPlayerScore.findMany({
        where: { matchupId: { in: finalMatchupIds } },
        select: {
          matchupId: true,
          memberId: true,
          playerId: true,
          outcome: true,
          clubResult: true,
          margin: true,
          multiplier: true,
          rawTotalsJson: true,
          countedTotalsJson: true,
        },
      })
    : [];
  const results = new Map(aflResults.map((result) => [result.id, result]));
  for (const result of context?.results.values() ?? []) results.set(result.id, result);
  const storedRowsByMatchupId = new Map<string, StoredNoLosersPlayerScore[]>();
  for (const row of storedRows) {
    const rows = storedRowsByMatchupId.get(row.matchupId) ?? [];
    rows.push(row);
    storedRowsByMatchupId.set(row.matchupId, rows);
  }
  return {
    games: buildNoLosersClubStrip({
      matches: rawMatches,
      results: [...results.values()],
      finishedMatchUids: new Set(
        context?.games.filter((game) => game.finished).map((game) => game.matchUid) ?? []
      ),
    }),
    storedRowsByMatchupId,
  };
}

type CurrentFixture = { leagueId: string; seasonId: string; fixtureVersion: number };
type LeagueCompetition = NonNullable<Awaited<ReturnType<typeof loadLeagueCompetitionSettings>>>;

/**
 * Gives the finals fixtures the teams that are known, once every regular round is final. Safe to run
 * again: it uses the seeds fixed the first time and never changes a fixture that has its teams.
 * Returns how many fixtures it filled.
 */
async function fillFinalsFixtures(
  settings: LeagueCompetition,
  currentFixture: CurrentFixture
): Promise<number> {
  const finalsTeams = settings.competitionRules.finalsTeams;
  const isSupportedFinalsTeamCount = (value: number): value is FinalsTeamCount =>
    value === 4 || value === 6 || value === 8;
  if (currentFixture.fixtureVersion === 0 || !isSupportedFinalsTeamCount(finalsTeams)) return 0;

  const incompleteRegularRounds = await prisma.leagueCompetitionRound.count({
    where: {
      ...currentFixtureRoundWhere(currentFixture),
      phase: 'REGULAR',
      status: { notIn: ['FINAL', 'NO_MATCHUP'] },
    },
  });
  if (incompleteRegularRounds > 0) return 0;

  const { updated } = await synchronizeFinalsFixtures({
    ...currentFixture,
    finalsTeams,
    // Only the first seeding uses this live order; later passes reuse the seeds it froze.
    rankSeeds: () => rankFinalsSeeds(settings, currentFixture, finalsTeams),
  });
  return updated;
}

/**
 * The finals seeds from the regular-season ladder, best first. When fewer teams are left in the league
 * than the finals need, the teams that played this fixture and have left take the last seeds, by the
 * same ladder order: they forfeit their finals, so their opponents go through. Null while a regular
 * matchup is waiting to be scored again, because the ladder leaves it out until then.
 */
async function rankFinalsSeeds(
  settings: LeagueCompetition,
  currentFixture: CurrentFixture,
  finalsTeams: FinalsTeamCount
): Promise<string[] | null> {
  const { leagueId, seasonId, fixtureVersion } = currentFixture;
  const reopenedMatchups = await prisma.leagueMatchup.count({
    where: {
      AND: [currentFixtureMatchupWhere(currentFixture), { phase: 'REGULAR' }, REOPENED_MATCHUP],
    },
  });
  if (reopenedMatchups > 0) return null;

  const regularScores = {
    leagueId,
    seasonId,
    status: 'FINAL',
    matchup: { fixtureVersion, phase: 'REGULAR' },
  } satisfies Prisma.LeagueMatchupScoreWhereInput;
  const { standingsTieBreakCategory } = settings.competitionRules;
  const [finalizedScores, tieBreakCategoryTotalByMemberId, teams] = await Promise.all([
    prisma.leagueMatchupScore.findMany({ where: regularScores, omit: { categoriesJson: true } }),
    loadFinalizedCategoryTotals(prisma, [
      { ...currentFixture, category: standingsTieBreakCategory },
    ]),
    prisma.leagueMember.findMany({
      where: { leagueId, OR: [{ isActive: true }, { matchupScores: { some: regularScores } }] },
      select: {
        id: true,
        teamName: true,
        teamLogoUrl: true,
        ...TEAM_SYMBOL_FRAMING_SELECT,
        draftSlot: true,
        isActive: true,
      },
    }),
  ]);
  const inLadderOrder = (members: typeof teams) =>
    buildLeagueStandings({
      members,
      standings: calculateStandingsRows({
        scoringMode: settings.scoringMode,
        memberIds: members.map((member) => member.id),
        finalizedScores,
      }).map((standing) => ({ id: `calculated-${standing.memberId}`, ...standing })),
      tieBreakCategoryTotalByMemberId,
      tieBreakDirection: settings.categoryDirections[standingsTieBreakCategory],
    }).map((standing) => standing.memberId);

  return [
    ...inLadderOrder(teams.filter((team) => team.isActive)),
    ...inLadderOrder(teams.filter((team) => !team.isActive)),
  ].slice(0, finalsTeams);
}

/** Bounds the scoring write (a league's matchups and members), not the stats fetch before it. */
const ROUND_SCORING_TRANSACTION_TIMEOUT_MS = 30_000;

export type RecalculateLeagueRoundBlockedReason =
  | 'UNSCORED_MATCHUP_IN_FINAL_ROUND'
  | 'AFL_MATCHES_NOT_FINAL'
  | 'AFL_RESULTS_MISSING'
  | 'FINAL_ROUND_RESULTS_UNJOINED'
  /** An overlapping run made this round's autosubs first. It scores the round; this one scored nothing. */
  | 'OVERTAKEN_BY_ANOTHER_RUN'
  | 'COMPETITION_NOT_PUBLISHED';

export type RecalculateLeagueRoundMatchupsResult =
  | {
      round: number;
      status: 'SCHEDULED' | 'LIVE' | 'FINAL';
      recalculated: number;
      scores: Array<{ matchupId: string; result: MatchupScoreResult }>;
      missingPlayerIds?: string[];
      unresolvedMatchupIds?: string[];
      waitingOnResults?: string[];
      roundStatus: NormalizedRoundMatchStatus;
    }
  | {
      round: number;
      status: 'SCHEDULED' | 'LIVE' | 'FINAL';
      recalculated: 0;
      scores: [];
      blocked: RecalculateLeagueRoundBlockedReason;
      unscoredMatchupIds?: string[];
      waitingOnResults?: string[];
      roundStatus: NormalizedRoundMatchStatus;
    };

export async function recalculateLeagueRoundMatchups({
  leagueId,
  round,
  finalize,
  actorMemberId,
  resultCorrections,
}: {
  leagueId: string;
  round: number;
  finalize?: boolean;
  /** The commissioner who asked for it; none means the scheduled job. Recorded on FINAL rescores. */
  actorMemberId?: string;
  /** The corrected AFL results that caused this re-score (No Losers, #1295). Recorded on FINAL rescores. */
  resultCorrections?: readonly ResultCorrection[];
}): Promise<RecalculateLeagueRoundMatchupsResult | null> {
  const settings = await loadLeagueCompetitionSettings(leagueId);
  if (!settings) return null;

  const fixtureVersion = settings.league.settings.competitionRulesVersion;
  const seasonId = activeSeasonIdOf(settings.league);
  // A league back in setup after an earlier publication has started a new season, whose fixture
  // version still names last season's rounds, or had its fixture withdrawn. Neither is ever scored.
  const seasonNotPublished = {
    round,
    status: 'SCHEDULED' as const,
    recalculated: 0,
    scores: [],
    blocked: 'COMPETITION_NOT_PUBLISHED' as const,
    roundStatus: noRoundStatus(),
  };
  if (settings.competitionStatus === 'SETUP' && fixtureVersion > 0) return seasonNotPublished;
  const currentFixture = { leagueId, seasonId, fixtureVersion };
  const loadRoundMatchups = () =>
    prisma.leagueMatchup.findMany({
      where: { ...currentFixtureMatchupWhere(currentFixture), round },
    });
  const [competitionRound, storedMatchups, initialLineups, members] = await Promise.all([
    fixtureVersion > 0
      ? prisma.leagueCompetitionRound.findFirst({
          where: { ...currentFixtureRoundWhere(currentFixture), round },
          select: { aflRound: true, season: { select: { year: true } } },
        })
      : Promise.resolve(null),
    loadRoundMatchups(),
    prisma.leagueLineup.findMany({
      where: { leagueId, seasonId, round },
      include: { players: { include: { player: true } } },
    }),
    prisma.leagueMember.findMany({
      // Removed managers keep their rows but no longer have a team on the ladder.
      where: { leagueId, isActive: true },
      select: {
        id: true,
        teamName: true,
        teamLogoUrl: true,
        ...TEAM_SYMBOL_FRAMING_SELECT,
        draftSlot: true,
      },
    }),
  ]);
  const aflRound = resolveAflRoundForScoring({
    fixtureVersion,
    fantasyRound: round,
    competitionRoundAflRound: competitionRound?.aflRound ?? null,
  });
  if (aflRound === null) {
    return {
      round,
      status: 'SCHEDULED' as const,
      recalculated: 0,
      scores: [],
      roundStatus: noRoundStatus(),
    };
  }
  // Finals get their teams when the round before them is scored. If that step was missed, it is done
  // here, so the league is not stuck for good.
  const teamsMissing = storedMatchups.some(
    (matchup) => matchup.phase === 'FINALS' && !matchup.homeMemberId && !matchup.awayMemberId
  );
  const matchups =
    teamsMissing && (await fillFinalsFixtures(settings, currentFixture)) > 0
      ? await loadRoundMatchups()
      : storedMatchups;
  // A finalized round with an unscored matchup is left as it is. Recalculating it would demote the
  // FINAL scores of its other matchups, and filling the missing lineup would score that matchup silently.
  const hasPlayers = (memberId: string) =>
    (initialLineups.find((lineup) => lineup.memberId === memberId)?.players.length ?? 0) > 0;
  const unscoredMatchupIds = matchups
    .filter(
      (matchup) =>
        matchup.homeMemberId &&
        matchup.awayMemberId &&
        matchup.status !== 'FINAL' &&
        !(hasPlayers(matchup.homeMemberId) && hasPlayers(matchup.awayMemberId))
    )
    .map((matchup) => matchup.id);
  if (unscoredMatchupIds.length > 0 && matchups.some((matchup) => matchup.status === 'FINAL')) {
    return {
      round,
      status: 'FINAL' as const,
      recalculated: 0,
      scores: [],
      blocked: 'UNSCORED_MATCHUP_IN_FINAL_ROUND' as const,
      unscoredMatchupIds,
      roundStatus: noRoundStatus(),
    };
  }
  const twoTeamMatchups = matchups.flatMap((matchup) =>
    matchup.homeMemberId && matchup.awayMemberId
      ? [{ ...matchup, homeMemberId: matchup.homeMemberId, awayMemberId: matchup.awayMemberId }]
      : []
  );
  // Nothing to score yet, such as a finals round before its teams are known. It must never be made
  // FINAL for having no unscored matchup.
  if (twoTeamMatchups.length === 0) {
    return {
      round,
      status: 'SCHEDULED' as const,
      recalculated: 0,
      scores: [],
      roundStatus: noRoundStatus(),
    };
  }
  // Managers only confirm changes: anyone without a saved lineup for this round gets their
  // default (last round's team, gaps filled by position, or a team picked by position). A FINAL
  // matchup is left alone: a team that forfeited it and has since added players gets no lineup for it.
  const nobodyEligible = new Set<string>();
  const carriedCount = await ensureDefaultLineups({
    leagueId,
    round,
    nobodyEligible,
    memberIds: twoTeamMatchups.flatMap((matchup) =>
      matchup.status === 'FINAL' ? [] : [matchup.homeMemberId, matchup.awayMemberId]
    ),
  });
  const lineups =
    carriedCount > 0
      ? await prisma.leagueLineup.findMany({
          where: { leagueId, seasonId, round },
          include: { players: { include: { player: true } } },
        })
      : initialLineups;
  const lineupsByMemberId = new Map(lineups.map((lineup) => [lineup.memberId, lineup]));
  const hasLineupPlayers = (memberId: string) =>
    (lineupsByMemberId.get(memberId)?.players.length ?? 0) > 0;
  const memberIdsInLeague = new Set(members.map((member) => member.id));
  const forfeits = await loadRoundForfeits({
    leagueId,
    matchups: twoTeamMatchups,
    hasLineupPlayers,
    isInLeague: (memberId) => memberIdsInLeague.has(memberId),
    nobodyEligible,
  });
  /** The matchup's teams that are scored on their players: both, or a forfeit's opponent. */
  const playingMemberIds = (matchup: (typeof twoTeamMatchups)[number]) => {
    const forfeit = forfeits.get(matchup.id);
    return [
      ...(forfeit === 'home' || forfeit === 'both' ? [] : [matchup.homeMemberId]),
      ...(forfeit === 'away' || forfeit === 'both' ? [] : [matchup.awayMemberId]),
    ];
  };
  // Each matchup is scored on its own: one team that has no lineup no longer holds up every other
  // matchup in the round.
  const scorableMatchups = twoTeamMatchups.filter((matchup) =>
    playingMemberIds(matchup).every(hasLineupPlayers)
  );
  const scorableMemberIds = new Set(scorableMatchups.flatMap(playingMemberIds));
  const scorableLineups = lineups.filter((lineup) => scorableMemberIds.has(lineup.memberId));
  const season = competitionRound?.season?.year ?? new Date().getFullYear();
  const {
    available,
    missingPlayerIds,
    totalsByPlayerId,
    nonPlayingReasonByPlayerId,
    roundStatus,
    statRows,
    rawMatches,
  } = await loadLivePlayerTotalsForRound(
    season,
    aflRound,
    scorableLineups.flatMap((lineup) =>
      lineup.players.map((assignment) => ({
        playerId: assignment.playerId,
        club: assignment.player.club,
      }))
    ),
    settings.categories
  );
  if (!available) {
    return {
      round,
      status: 'SCHEDULED' as const,
      recalculated: 0,
      scores: [],
      // Lineup players with no stat totals; the scheduled job reports them when the round stalls.
      missingPlayerIds,
      roundStatus: { ...roundStatus, hasUnavailableStatus: true },
    };
  }
  // A commissioner cannot finalize a round before every AFL match in it is final.
  if (finalize && !roundStatus.allFinal) {
    return {
      round,
      status: 'SCHEDULED' as const,
      recalculated: 0,
      scores: [],
      blocked: 'AFL_MATCHES_NOT_FINAL' as const,
      roundStatus,
    };
  }
  // Nobody forfeits before the round's AFL matches are over: the team may still add players.
  const canScore = (matchup: (typeof twoTeamMatchups)[number]) =>
    scorableMatchups.includes(matchup) && (roundStatus.allFinal || !forfeits.has(matchup.id));
  const unresolvedMatchupIds = twoTeamMatchups
    .filter((matchup) => matchup.status !== 'FINAL' && !canScore(matchup))
    .map((matchup) => matchup.id);
  const recalculatedStatus = resolveRecalculatedMatchupStatus({
    finalize: Boolean(finalize),
    unresolvedMatchups: unresolvedMatchupIds.length,
    roundStatus,
  });
  const resolvedLineupsByMemberId = new Map<
    string,
    { players: Array<{ playerId: string; slot: LeagueLineupSlot }> }
  >(scorableLineups.map((lineup) => [lineup.memberId, lineup]));
  if (roundStatus.allFinal && nonPlayingReasonByPlayerId.size > 0) {
    try {
      // One at a time and in one order for every run, so of two overlapping runs exactly one stands
      // down: they meet at the first lineup that needs an autosub, not each at a different one.
      const inOrder = [...scorableLineups].sort((a, b) => (a.id < b.id ? -1 : 1));
      for (const lineup of inOrder) {
        resolvedLineupsByMemberId.set(lineup.memberId, {
          players: await resolveAndPersistLineupAutosubs({
            leagueId,
            lineupId: lineup.id,
            players: lineup.players,
            nonPlayingReasonByPlayerId,
          }),
        });
      }
    } catch (error) {
      if (!(error instanceof AutosubStaleStateError)) throw error;
      return {
        round,
        status: matchups.some((matchup) => matchup.status === 'FINAL') ? 'FINAL' : 'LIVE',
        recalculated: 0,
        scores: [],
        blocked: 'OVERTAKEN_BY_ANOTHER_RUN' as const,
        roundStatus,
      };
    }
  }
  // No Losers (#1294): each side is scored on counted totals (autosubs above are unchanged, BR-18).
  const noLosers =
    settings.leagueFormat === 'NO_LOSERS'
      ? await loadNoLosersRoundContext({ season, statRows, matches: rawMatches })
      : null;
  const lineupScoringPlayers = (memberId: string) =>
    resolvedLineupsByMemberId.get(memberId)?.players.map((player) => ({
      playerId: player.playerId,
      slot: player.slot,
      totals: totalsByPlayerId.get(player.playerId) ?? {},
    })) ?? [];
  const noLosersScores = new Map<string, NoLosersLineupScore>(
    noLosers
      ? [...scorableMemberIds].map(
          (memberId) =>
            [memberId, scoreNoLosersLineup(lineupScoringPlayers(memberId), noLosers)] as const
        )
      : []
  );
  // BR-08: a No Losers round cannot be FINAL while a game's result is missing or a counted player
  // cannot be joined to his; it stays LIVE and names the game.
  const waitingOnResults = noLosers
    ? noLosersWaitingOn(
        noLosers,
        [...noLosersScores.values()].flatMap((score) => score.rule.players)
      )
    : [];
  if (finalize && waitingOnResults.length > 0) {
    return {
      round,
      status: 'LIVE' as const,
      recalculated: 0,
      scores: [],
      blocked: 'AFL_RESULTS_MISSING' as const,
      waitingOnResults,
      roundStatus,
    };
  }
  // A FINAL round is never silently demoted to LIVE (#1315): if a corrected result can no longer be
  // joined (say its round label changed), the stored FINAL scores stay and the run is refused, so
  // the scoring job logs it as an error. The missing-result alert names the game.
  if (waitingOnResults.length > 0 && matchups.some((matchup) => matchup.status === 'FINAL')) {
    return {
      round,
      status: 'FINAL' as const,
      recalculated: 0,
      scores: [],
      blocked: 'FINAL_ROUND_RESULTS_UNJOINED' as const,
      waitingOnResults,
      roundStatus,
    };
  }
  const status =
    recalculatedStatus === 'FINAL' && waitingOnResults.length > 0 ? 'LIVE' : recalculatedStatus;
  const scoringPlayers = (memberId: string) =>
    noLosersScores.get(memberId)?.players ?? lineupScoringPlayers(memberId);
  const finalizedAt = status === 'FINAL' ? new Date() : null;
  // A FINAL forfeit stands. It is scored again only with a FINAL round, on the stored forfeit, so a
  // stat correction still reaches the opponent's totals; a re-score that sends the round back to LIVE
  // leaves it as it is.
  const matchupsToScore = scorableMatchups.filter(
    (matchup) =>
      canScore(matchup) &&
      !(forfeits.has(matchup.id) && matchup.status === 'FINAL' && status !== 'FINAL')
  );
  const calculatedScores = matchupsToScore.map((matchup) => {
    const { homeMemberId, awayMemberId } = matchup;
    const totalsOf = (memberId: string) =>
      aggregateLineupCategoryTotals({
        categories: settings.categories,
        players: scoringPlayers(memberId),
      });
    const { categories, categoryDirections, scoringMode } = settings;
    const forfeit = forfeits.get(matchup.id);
    if (forfeit) {
      const [opponentId] = playingMemberIds(matchup);
      const totals = opponentId ? totalsOf(opponentId) : {};
      const pointsFor = sumCategoryTotals(totals, categories);
      return {
        matchupId: matchup.id,
        homeMemberId,
        awayMemberId,
        result: scoreForfeit({ categories, categoryDirections, totals, forfeit }),
        homePointsFor: opponentId === homeMemberId ? pointsFor : 0,
        awayPointsFor: opponentId === awayMemberId ? pointsFor : 0,
      };
    }
    const homeTotals = totalsOf(homeMemberId);
    const awayTotals = totalsOf(awayMemberId);
    return {
      matchupId: matchup.id,
      homeMemberId,
      awayMemberId,
      result: scoreHeadToHeadCategories({
        categories,
        categoryDirections,
        homeTotals,
        awayTotals,
        scoringMode,
      }),
      homePointsFor: sumCategoryTotals(homeTotals, categories),
      awayPointsFor: sumCategoryTotals(awayTotals, categories),
    };
  });
  // Nothing was scored, so nothing is written; the caller still learns the round's real status.
  if (calculatedScores.length === 0) {
    return {
      round,
      status,
      recalculated: 0,
      scores: [],
      unresolvedMatchupIds,
      ...(noLosers ? { waitingOnResults } : {}),
      roundStatus,
    };
  }

  // Scores, the round status and the standings are written in one transaction, so a crash or timeout
  // cannot leave some matchups final while the round and the ladder are stale. The no-op write on the
  // league row (as in joinLeague) makes a second run for the same league wait for this one, so two
  // runs cannot interleave their standings. It matches only while the season this run read is still
  // the active one: a run that waited behind "Start next season" writes nothing to the season it left.
  // Set when bite rights were synced, so open bites are announced after the commit.
  const biteSync = { ran: false };
  const finalized = await prisma.$transaction(
    async (tx) => {
      const locked =
        await tx.$executeRaw`UPDATE "League" SET "ownerId" = "ownerId" WHERE "id" = ${leagueId} AND "activeSeasonId" = ${seasonId}`;
      if (locked === 0) return 'SEASON_CHANGED' as const;
      const finalBefore = await loadFinalMatchupSnapshots(
        tx,
        leagueId,
        calculatedScores.map((scored) => scored.matchupId)
      );
      const resultAfter = new Map<string, MatchupResultSnapshot>();

      const preparedMatchups = calculatedScores.map((scored) => {
        // Null for a draw, and when both teams forfeited.
        const winnerMemberId = scored.result.homeMatchupWin
          ? scored.homeMemberId
          : scored.result.awayMatchupWin
            ? scored.awayMemberId
            : null;
        const mirroredCategories = mirrorCategoryRows(scored.result.categories);
        resultAfter.set(scored.matchupId, {
          status,
          winnerMemberId,
          homeCategoryWins: scored.result.homeCategoryWins,
          awayCategoryWins: scored.result.awayCategoryWins,
          drawnCategories: scored.result.drawnCategories,
          scores: [
            {
              memberId: scored.homeMemberId,
              categoriesJson: scored.result.categories,
              pointsFor: scored.homePointsFor,
            },
            {
              memberId: scored.awayMemberId,
              categoriesJson: mirroredCategories,
              pointsFor: scored.awayPointsFor,
            },
          ],
        });
        return { scored, winnerMemberId, mirroredCategories };
      });

      if (preparedMatchups.length > 0) {
        await Promise.all(
          preparedMatchups.map(({ scored, winnerMemberId }) =>
            tx.leagueMatchup.update({
              where: { id: scored.matchupId },
              data: {
                status,
                finalizedAt,
                winnerMemberId,
                homeCategoryWins: scored.result.homeCategoryWins,
                awayCategoryWins: scored.result.awayCategoryWins,
                drawnCategories: scored.result.drawnCategories,
              },
            })
          )
        );
        await Promise.all(
          preparedMatchups.flatMap(({ scored, mirroredCategories }) => {
            const { matchupId, result } = scored;
            const shared = {
              categoryDraws: result.drawnCategories,
              matchupDraw: result.matchupDraw,
              status,
              finalizedAt,
            };
            const sides = [
              {
                memberId: scored.homeMemberId,
                row: {
                  ...shared,
                  categoriesJson: result.categories,
                  categoryWins: result.homeCategoryWins,
                  categoryLosses: result.homeCategoryLosses,
                  pointsFor: scored.homePointsFor,
                  pointsAgainst: scored.awayPointsFor,
                  matchupWin: result.homeMatchupWin,
                  matchupLoss: result.homeMatchupLoss,
                },
              },
              {
                memberId: scored.awayMemberId,
                row: {
                  ...shared,
                  categoriesJson: mirroredCategories,
                  categoryWins: result.awayCategoryWins,
                  categoryLosses: result.awayCategoryLosses,
                  pointsFor: scored.awayPointsFor,
                  pointsAgainst: scored.homePointsFor,
                  matchupWin: result.awayMatchupWin,
                  matchupLoss: result.awayMatchupLoss,
                },
              },
            ];
            return sides.map(({ memberId, row }) =>
              tx.leagueMatchupScore.upsert({
                where: { matchupId_memberId: { matchupId, memberId } },
                create: { leagueId, seasonId, matchupId, memberId, round, ...row },
                update: row,
              })
            );
          })
        );
      }
      if (noLosers) {
        // BR-21: the per-player breakdown is replaced with the team totals it re-derives.
        await tx.leagueMatchupPlayerScore.deleteMany({
          where: { matchupId: { in: calculatedScores.map((scored) => scored.matchupId) } },
        });
        await tx.leagueMatchupPlayerScore.createMany({
          data: calculatedScores.flatMap((scored) =>
            [scored.homeMemberId, scored.awayMemberId].flatMap((memberId) => {
              const score = noLosersScores.get(memberId);
              return score
                ? noLosersPlayerScoreRows(score, noLosers, {
                    leagueId,
                    seasonId,
                    matchupId: scored.matchupId,
                    memberId,
                    round,
                  })
                : [];
            })
          ),
        });
      }
      await recordFinalRoundRescores(tx, {
        leagueId,
        seasonId,
        round,
        actorMemberId: actorMemberId ?? null,
        resultCorrections,
        before: finalBefore,
        after: resultAfter,
      });
      // BR-17 to BR-19, BR-33: bite rights follow the result in the same transaction.
      const bloodsuckerMemberId = resolveBloodsuckerMemberId(
        settings.league.settings,
        members.map((member) => member.id)
      );
      if (bloodsuckerMemberId) {
        biteSync.ran = true;
        await syncBloodsuckerBites(tx, {
          leagueId,
          seasonId,
          round,
          fixtureVersion,
          bloodsuckerMemberId,
          actorMemberId: actorMemberId ?? null,
          matchups: calculatedScores.flatMap((scored) => {
            const matchup = matchups.find((row) => row.id === scored.matchupId);
            return matchup
              ? [
                  {
                    id: matchup.id,
                    competitionRoundId: matchup.competitionRoundId,
                    phase: matchup.phase,
                    homeMemberId: matchup.homeMemberId,
                    awayMemberId: matchup.awayMemberId,
                    status,
                    winnerMemberId: resultAfter.get(matchup.id)?.winnerMemberId ?? null,
                    forfeit: scored.result.forfeit !== undefined,
                  },
                ]
              : [];
          }),
          previousWinners: new Map(
            [...finalBefore].map(([matchupId, snapshot]) => [matchupId, snapshot.winnerMemberId])
          ),
          now: new Date(),
        });
      }

      // League-05: a published season is ACTIVE from its first scored round, live or final.
      if (fixtureVersion > 0) {
        await tx.leagueSettings.updateMany({
          where: { league: { id: leagueId }, competitionStatus: { in: ['PUBLISHED', 'PENDING'] } },
          data: { competitionStatus: 'ACTIVE' },
        });
      }

      if (status !== 'FINAL') return 'NOT_FINAL' as const;

      if (fixtureVersion > 0) {
        await tx.leagueCompetitionRound.update({
          where: { leagueId_fixtureVersion_round: { leagueId, fixtureVersion, round } },
          data: { status: 'FINAL', lockedAt: new Date() },
        });
        // COMPLETE once every round is FINAL. Finals rounds exist from publication, so this is
        // the grand final, or the last regular round in a league with no finals.
        const roundsLeft = await tx.leagueCompetitionRound.count({
          where: {
            ...currentFixtureRoundWhere(currentFixture),
            status: { notIn: ['FINAL', 'NO_MATCHUP'] },
          },
        });
        if (roundsLeft === 0) {
          await tx.leagueSettings.updateMany({
            where: { league: { id: leagueId }, competitionStatus: 'ACTIVE' },
            data: { competitionStatus: 'COMPLETE' },
          });
        }
      }

      const finalizedScores = await tx.leagueMatchupScore.findMany({
        where: {
          leagueId,
          seasonId,
          status: 'FINAL',
          matchup: { fixtureVersion, phase: 'REGULAR' },
        },
      });
      const standings = calculateStandingsRows({
        scoringMode: settings.scoringMode,
        memberIds: members.map((member) => member.id),
        finalizedScores,
      });

      if (standings.length > 0) {
        await Promise.all(
          standings.map((standing) =>
            tx.leagueStanding.upsert({
              where: {
                leagueId_seasonId_memberId: { leagueId, seasonId, memberId: standing.memberId },
              },
              create: { leagueId, seasonId, ...standing },
              update: standing,
            })
          )
        );
      }

      return 'FINAL' as const;
    },
    { timeout: ROUND_SCORING_TRANSACTION_TIMEOUT_MS }
  );

  if (finalized === 'SEASON_CHANGED') return seasonNotPublished;

  // #1343: the league is told about each bite granted in this round. Best effort, after the commit.
  if (biteSync.ran) await publishBiteGrantActivity({ leagueId, seasonId, round });

  // Finals fixtures follow from the regular-season ladder when it first completes; a later
  // recalculation advances the bracket from those frozen seeds.
  if (finalized === 'FINAL') await fillFinalsFixtures(settings, currentFixture);

  return {
    round,
    status,
    recalculated: calculatedScores.length,
    scores: calculatedScores.map(({ matchupId, result }) => ({ matchupId, result })),
    // Matchups with two teams left unscored; they keep the round from FINAL.
    unresolvedMatchupIds,
    ...(noLosers ? { waitingOnResults } : {}),
    roundStatus,
  };
}
