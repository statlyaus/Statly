import {
  DEFAULT_DRAFT_POSITION_LIMITS,
  type DraftPositionLimits,
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
} from '@/lib/draftSettings';
import { MAX_LEAGUE_TEAMS, MIN_LEAGUE_TEAMS } from '@/lib/leagues/leagueCapacity';
import { positionSuitsSlot } from '@/lib/leagues/lineupAutoFill';
import {
  assignRosterSpots,
  createAutoPickRosterFit,
  noOpenRosterSpotMessage,
  type RosterSlotAllocation,
} from '@/lib/draft/autoPickRosterFit';
import {
  FANTASY_CATEGORIES,
  type FantasyCategoryKey,
  type ScoringStatKey,
} from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';

export type PracticeDraftFormat = 'SNAKE' | 'LINEAR';

export type PracticeDraftPresetId = 'QUICK_10' | 'STANDARD_22';

export type BotPersonality = 'BALANCED' | 'MIDFIELD_HEAVY' | 'RUCK_EARLY' | 'VALUE_HUNTER';

export type PracticeBotSpeed = 'INSTANT' | 'FAST' | 'REALISTIC';

export type PracticeCategoryKey = FantasyCategoryKey;

export interface PracticeCategory {
  key: PracticeCategoryKey;
  short: string;
  label: string;
  /** Set when the lower total wins the category. */
  lowWins?: true;
}

/** What a practice draft with no league behind it scores. */
export const PRACTICE_NINE_CATEGORIES: readonly PracticeCategory[] = [
  { key: 'goals', short: 'GLS', label: 'Goals' },
  { key: 'tackles', short: 'TCK', label: 'Tackles' },
  { key: 'inside50s', short: 'I50', label: 'Inside 50s' },
  { key: 'intercepts', short: 'INT', label: 'Intercepts' },
  { key: 'contestedMarks', short: 'CM', label: 'Contested Marks' },
  { key: 'rebound50s', short: 'R50', label: 'Rebound 50s' },
  { key: 'contestedPossessions', short: 'CP', label: 'Contested Poss.' },
  { key: 'effectiveDisposals', short: 'ED', label: 'Effective Disp.' },
  { key: 'scoreInvolvements', short: 'SI', label: 'Score Involv.' },
];

/** A league's own categories, named as the practice room names them. */
export function toPracticeCategories(
  keys: readonly FantasyCategoryKey[],
  directions: Partial<Record<FantasyCategoryKey, CategoryDirection>>
): readonly PracticeCategory[] {
  if (keys.length === 0) return PRACTICE_NINE_CATEGORIES;
  return keys.map((key) => {
    const known = PRACTICE_NINE_CATEGORIES.find((category) => category.key === key);
    const { label, abbrev } = FANTASY_CATEGORIES[key];
    return {
      key,
      short: known?.short ?? abbrev ?? label,
      label: known?.label ?? label,
      ...(directions[key] === 'LOW_WINS' && { lowWins: true as const }),
    };
  });
}

export type PracticeDraftPlayerStats = Partial<Record<ScoringStatKey, number | null>>;

export interface PracticeDraftPlayer {
  id: string;
  name: string;
  club: string;
  position: string;
  games: number;
  /** Z-score sum over the draft's categories, or null for unranked/rookie players. */
  overall: number | null;
  /** 1-based overall rank in the loaded pool. */
  rank: number;
  /** Per-game averages from the latest stats season for draft evaluation. */
  perGame?: PracticeDraftPlayerStats;
  /**
   * Z-scores by category. The loaded pool holds every category on offer, higher always better;
   * `scorePracticePool` narrows it to one draft's categories and their directions.
   */
  categoryZ?: Partial<Record<PracticeCategoryKey, number | null>>;
  /** Home-and-away AFL bye rounds for the player's club (e.g. [14] or [3, 14]). */
  byeRounds?: number[];
}

/** The pool as these categories value it: Z-scores, totals and ranks, best first. */
export function scorePracticePool(
  pool: readonly PracticeDraftPlayer[],
  categories: readonly PracticeCategory[]
): PracticeDraftPlayer[] {
  return pool
    .map((player) => {
      if (!player.categoryZ) return player;
      const categoryZ: NonNullable<PracticeDraftPlayer['categoryZ']> = {};
      let overall: number | null = null;
      for (const { key, lowWins } of categories) {
        const z = player.categoryZ[key];
        if (typeof z !== 'number' || !Number.isFinite(z)) continue;
        categoryZ[key] = lowWins ? -z : z;
        overall = (overall ?? 0) + (lowWins ? -z : z);
      }
      return { ...player, categoryZ, overall };
    })
    .sort(
      (a, b) =>
        (b.overall ?? Number.NEGATIVE_INFINITY) - (a.overall ?? Number.NEGATIVE_INFINITY) ||
        a.rank - b.rank
    )
    .map((player, index) => ({ ...player, rank: index + 1 }));
}

export interface PracticeDraftPreset {
  id: PracticeDraftPresetId;
  label: string;
  description: string;
  positionLimits: DraftPositionLimits;
}

export const PRACTICE_DRAFT_PRESETS: Record<PracticeDraftPresetId, PracticeDraftPreset> = {
  QUICK_10: {
    id: 'QUICK_10',
    label: 'Quick mock (10 rounds)',
    description: '2 DEF, 4 MID, 1 RUC, 2 FWD, 1 BENCH — fast 2-minute practice',
    positionLimits: { DEF: 2, MID: 4, RUC: 1, FWD: 2, BENCH: 1 },
  },
  STANDARD_22: {
    id: 'STANDARD_22',
    label: 'Full AFL squad (22 rounds)',
    description: '5 DEF, 7 MID, 2 RUC, 4 FWD, 4 BENCH — standard league draft',
    positionLimits: { ...DEFAULT_DRAFT_POSITION_LIMITS },
  },
};

export const PRACTICE_BOT_NAMES: readonly string[] = [
  'Gawn & Out',
  'Daicos Dynasty',
  'Bontemps',
  'Cripps Keepers',
  'Laird of the Rings',
  'Heeney Weenies',
  'Merrettocracy',
  'Butters Side Up',
  'Serong Yet So Right',
  'Gulden Opportunity',
  'Sheezel Louise',
];

const BOT_PERSONALITIES: readonly BotPersonality[] = [
  'BALANCED',
  'MIDFIELD_HEAVY',
  'RUCK_EARLY',
  'VALUE_HUNTER',
];

export const BOT_PERSONALITY_LABELS: Record<BotPersonality, string> = {
  BALANCED: 'Balanced',
  MIDFIELD_HEAVY: 'Midfield Heavy',
  RUCK_EARLY: 'Ruck Early',
  VALUE_HUNTER: 'Best Available',
};

export interface PracticeDraftConfig {
  teamCount: number;
  userSlot: number; // 1-based slot (1..teamCount)
  format: PracticeDraftFormat;
  presetId: PracticeDraftPresetId;
  positionLimits: DraftPositionLimits;
  pickSeconds: number; // 0 = untimed
  botSpeed: PracticeBotSpeed;
  seed: number;
  /** The league's categories; none means the usual nine, as does a draft saved before this. */
  categories?: readonly PracticeCategory[];
}

export function practiceCategoriesOf(config: PracticeDraftConfig): readonly PracticeCategory[] {
  return config.categories ?? PRACTICE_NINE_CATEGORIES;
}

export interface PracticeDraftTeam {
  id: string;
  name: string;
  slot: number; // 1-based
  isUser: boolean;
  personality: BotPersonality | null;
  picks: PracticeDraftPick[];
}

export interface PracticeDraftPick {
  pickNumber: number; // 1-based overall
  round: number; // 1-based
  pickInRound: number; // 1-based
  teamId: string;
  player: PracticeDraftPlayer;
  isAutoPick: boolean;
}

export interface PracticeDraftState {
  config: PracticeDraftConfig;
  teams: PracticeDraftTeam[];
  picks: PracticeDraftPick[];
  draftedPlayerIds: string[];
  totalPicks: number;
  currentPickNumber: number; // 1..totalPicks, or totalPicks + 1 when completed
  completed: boolean;
}

export interface PracticeTeamSummary {
  teamId: string;
  teamName: string;
  isUser: boolean;
  personality: BotPersonality | null;
  totalOverall: number;
  averageOverall: number;
  rank: number;
  positionCounts: Record<'DEF' | 'MID' | 'RUC' | 'FWD', number>;
  bestValuePick: PracticeDraftPick | null;
}

const STARTING_LINES = ['DEF', 'MID', 'RUC', 'FWD'] as const;
type StartingLine = (typeof STARTING_LINES)[number];

/** Deterministic mulberry32 PRNG returning values in [0, 1). */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getTotalRounds(limits: DraftPositionLimits): number {
  return getRosterSizeFromPositionLimits(limits) + getBenchSizeFromPositionLimits(limits);
}

/** 0-based team index on the clock for a 1-based overall pickNumber. */
export function getTeamIndexForPick(
  pickNumber: number,
  teamCount: number,
  format: PracticeDraftFormat
): number {
  const zeroBased = Math.max(0, pickNumber - 1);
  const roundIndex = Math.floor(zeroBased / teamCount);
  const offsetInRound = zeroBased % teamCount;
  if (format === 'SNAKE' && roundIndex % 2 === 1) {
    return teamCount - 1 - offsetInRound;
  }
  return offsetInRound;
}

export function getRoundAndPickInRound(
  pickNumber: number,
  teamCount: number
): { round: number; pickInRound: number } {
  const zeroBased = Math.max(0, pickNumber - 1);
  return {
    round: Math.floor(zeroBased / teamCount) + 1,
    pickInRound: (zeroBased % teamCount) + 1,
  };
}

export function createPracticeDraftState(
  config: PracticeDraftConfig,
  playerCount: number
): PracticeDraftState {
  const teamCount = Math.min(
    MAX_LEAGUE_TEAMS,
    Math.max(MIN_LEAGUE_TEAMS, Math.floor(config.teamCount))
  );
  const userSlot = Math.min(teamCount, Math.max(1, Math.floor(config.userSlot)));
  const rounds = getTotalRounds(config.positionLimits);
  const totalPicks = Math.min(teamCount * rounds, Math.max(0, playerCount));
  const rng = createSeededRandom(config.seed);

  // Shuffle bot names deterministically for variety across drafts.
  const botNames = [...PRACTICE_BOT_NAMES];
  for (let i = botNames.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [botNames[i], botNames[j]] = [botNames[j], botNames[i]];
  }

  let botCounter = 0;
  const teams: PracticeDraftTeam[] = Array.from({ length: teamCount }, (_, index) => {
    const slot = index + 1;
    if (slot === userSlot) {
      return {
        id: 'team-user',
        name: 'Your Squad',
        slot,
        isUser: true,
        personality: null,
        picks: [],
      };
    }
    const name = botNames[botCounter % botNames.length] ?? `Bot ${botCounter + 1}`;
    const personality = BOT_PERSONALITIES[botCounter % BOT_PERSONALITIES.length];
    botCounter += 1;
    return {
      id: `team-bot-${slot}`,
      name,
      slot,
      isUser: false,
      personality,
      picks: [],
    };
  });

  return {
    config: { ...config, teamCount, userSlot },
    teams,
    picks: [],
    draftedPlayerIds: [],
    totalPicks,
    currentPickNumber: 1,
    completed: totalPicks === 0,
  };
}

export function getOnClockTeam(state: PracticeDraftState): PracticeDraftTeam | null {
  if (state.completed || state.currentPickNumber > state.totalPicks) return null;
  const index = getTeamIndexForPick(
    state.currentPickNumber,
    state.config.teamCount,
    state.config.format
  );
  return state.teams[index] ?? null;
}

export function getTeamRosterAllocation(
  team: PracticeDraftTeam | null,
  positionLimits: DraftPositionLimits
): RosterSlotAllocation {
  return assignRosterSpots(
    positionLimits,
    (team?.picks ?? []).map((pick) => pick.player.position)
  );
}

export function createTeamDraftFitChecker(
  team: PracticeDraftTeam | null,
  positionLimits: DraftPositionLimits
): (playerPosition: string | null) => { allowed: boolean; reason?: string } {
  if (!team) return () => ({ allowed: false });
  const fits = createAutoPickRosterFit(
    positionLimits,
    team.picks.map((pick) => pick.player.position)
  );
  return (playerPosition) =>
    fits(playerPosition)
      ? { allowed: true }
      : { allowed: false, reason: noOpenRosterSpotMessage(playerPosition) };
}

export function canTeamDraftPlayer(
  team: PracticeDraftTeam,
  positionLimits: DraftPositionLimits,
  playerPosition: string | null
): { allowed: boolean; reason?: string } {
  return createTeamDraftFitChecker(team, positionLimits)(playerPosition);
}

function countPrimaryLineCoverage(team: PracticeDraftTeam): Record<StartingLine, number> {
  const counts: Record<StartingLine, number> = { DEF: 0, MID: 0, RUC: 0, FWD: 0 };
  for (const pick of team.picks) {
    const matched = STARTING_LINES.filter((line) => positionSuitsSlot(pick.player.position, line));
    if (matched.length === 1) {
      counts[matched[0]] += 1;
    } else if (matched.length > 1) {
      // Credit dual-position players partially across both eligible lines so bots still value DPP.
      for (const line of matched) {
        counts[line] += 0.6;
      }
    }
  }
  return counts;
}

function baseValueForPlayer(player: PracticeDraftPlayer, totalPoolSize: number): number {
  if (player.overall !== null && Number.isFinite(player.overall)) {
    return player.overall;
  }
  // Unranked/rookie players sit smoothly below ranked players in rank order.
  return -6 - player.rank / Math.max(1, totalPoolSize);
}

/**
 * Selects a realistic legal pick for a bot team, respecting bipartite roster-fit limits,
 * positional scarcity, bot personality, and light draft variance.
 */
export function chooseBotPick(
  state: PracticeDraftState,
  allPlayers: readonly PracticeDraftPlayer[],
  team: PracticeDraftTeam
): PracticeDraftPlayer | null {
  const draftedSet = new Set(state.draftedPlayerIds);
  const fits = createAutoPickRosterFit(
    state.config.positionLimits,
    team.picks.map((pick) => pick.player.position)
  );

  const legalCandidates = allPlayers.filter(
    (player) => !draftedSet.has(player.id) && fits(player.position)
  );
  if (legalCandidates.length === 0) return null;

  const { round } = getRoundAndPickInRound(state.currentPickNumber, state.config.teamCount);
  const totalRounds = getTotalRounds(state.config.positionLimits);
  const progress = totalRounds > 0 ? round / totalRounds : 0;
  const lineCounts = countPrimaryLineCoverage(team);
  const personality = team.personality ?? 'BALANCED';

  const scored = legalCandidates.map((player) => {
    let score = baseValueForPlayer(player, allPlayers.length);
    const eligibleLines = STARTING_LINES.filter((line) => positionSuitsSlot(player.position, line));

    // Reward filling unfilled starting lines, with stronger urgency later in the draft.
    let bestNeedBoost = -0.35;
    for (const line of eligibleLines) {
      const limit = state.config.positionLimits[line];
      const remainingNeed = Math.max(0, limit - lineCounts[line]);
      if (remainingNeed > 0) {
        const urgency = 0.6 + progress * 1.4;
        const boost = (remainingNeed / Math.max(1, limit)) * urgency;
        if (boost > bestNeedBoost) bestNeedBoost = boost;
      }
    }
    score += bestNeedBoost;

    // Small dual-position flexibility bonus.
    if (eligibleLines.length > 1) {
      score += 0.25;
    }

    // Personality flavor.
    if (personality === 'MIDFIELD_HEAVY' && eligibleLines.includes('MID')) {
      score += round <= 6 ? 0.65 : 0.25;
    } else if (
      personality === 'RUCK_EARLY' &&
      eligibleLines.includes('RUC') &&
      lineCounts.RUC < state.config.positionLimits.RUC &&
      round <= 5
    ) {
      score += 1.25;
    } else if (personality === 'VALUE_HUNTER') {
      // Lean closer to raw Z-score value.
      score = baseValueForPlayer(player, allPlayers.length) * 1.15 + bestNeedBoost * 0.45;
    }

    return { player, score };
  });

  scored.sort((a, b) => b.score - a.score || a.player.rank - b.player.rank);

  // Pick from top 4 candidates with heavily top-weighted probabilities so bots feel human.
  const rng = createSeededRandom(state.config.seed ^ (state.currentPickNumber * 2654435761));
  const topSlice = scored.slice(0, Math.min(4, scored.length));
  const bestScore = topSlice[0].score;
  // Only consider alternatives within a reasonable value window of the #1 candidate.
  const competitive = topSlice.filter((entry) => bestScore - entry.score <= 1.2);
  const weights = competitive.map((_, index) => Math.pow(0.45, index));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  let roll = rng() * totalWeight;
  for (let i = 0; i < competitive.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return competitive[i].player;
  }
  return competitive[0].player;
}

/**
 * Selects an auto-pick for the user: first legal available player from their queue,
 * falling back to the highest-ranked legal available player.
 */
export function chooseUserAutoPick(
  state: PracticeDraftState,
  allPlayers: readonly PracticeDraftPlayer[],
  queuePlayerIds: readonly string[]
): PracticeDraftPlayer | null {
  const team = getOnClockTeam(state);
  if (!team) return null;
  const draftedSet = new Set(state.draftedPlayerIds);
  const fits = createAutoPickRosterFit(
    state.config.positionLimits,
    team.picks.map((pick) => pick.player.position)
  );

  const byId = new Map(allPlayers.map((player) => [player.id, player]));
  for (const queuedId of queuePlayerIds) {
    if (draftedSet.has(queuedId)) continue;
    const queued = byId.get(queuedId);
    if (queued && fits(queued.position)) return queued;
  }

  return allPlayers.find((player) => !draftedSet.has(player.id) && fits(player.position)) ?? null;
}

export function applyPracticePick(
  state: PracticeDraftState,
  player: PracticeDraftPlayer,
  isAutoPick: boolean
): PracticeDraftState {
  if (state.completed) return state;
  const onClock = getOnClockTeam(state);
  if (!onClock) return state;
  if (state.draftedPlayerIds.includes(player.id)) return state;

  const { allowed } = canTeamDraftPlayer(onClock, state.config.positionLimits, player.position);
  if (!allowed) return state;

  const { round, pickInRound } = getRoundAndPickInRound(
    state.currentPickNumber,
    state.config.teamCount
  );
  const pick: PracticeDraftPick = {
    pickNumber: state.currentPickNumber,
    round,
    pickInRound,
    teamId: onClock.id,
    player,
    isAutoPick,
  };

  const teams = state.teams.map((team) =>
    team.id === onClock.id ? { ...team, picks: [...team.picks, pick] } : team
  );
  const nextPickNumber = state.currentPickNumber + 1;

  return {
    ...state,
    teams,
    picks: [...state.picks, pick],
    draftedPlayerIds: [...state.draftedPlayerIds, player.id],
    currentPickNumber: nextPickNumber,
    completed: nextPickNumber > state.totalPicks,
  };
}

export function buildPracticeDraftSummary(state: PracticeDraftState): PracticeTeamSummary[] {
  const summaries = state.teams.map((team) => {
    const positionCounts: Record<StartingLine, number> = { DEF: 0, MID: 0, RUC: 0, FWD: 0 };
    let totalOverall = 0;
    let rankedCount = 0;
    let bestValuePick: PracticeDraftPick | null = null;
    let bestValueDelta = Number.NEGATIVE_INFINITY;

    for (const pick of team.picks) {
      const primary = STARTING_LINES.find((line) => positionSuitsSlot(pick.player.position, line));
      if (primary) positionCounts[primary] += 1;

      if (pick.player.overall !== null && Number.isFinite(pick.player.overall)) {
        totalOverall += pick.player.overall;
        rankedCount += 1;
      }

      // Value delta: drafted later than their overall rank (positive = steal).
      const delta = pick.pickNumber - pick.player.rank;
      if (delta > bestValueDelta) {
        bestValueDelta = delta;
        bestValuePick = pick;
      }
    }

    return {
      teamId: team.id,
      teamName: team.name,
      isUser: team.isUser,
      personality: team.personality,
      totalOverall,
      averageOverall: rankedCount > 0 ? totalOverall / rankedCount : 0,
      rank: 1,
      positionCounts,
      bestValuePick,
    };
  });

  summaries.sort((a, b) => b.totalOverall - a.totalOverall);
  return summaries.map((summary, index) => ({
    ...summary,
    rank: index + 1,
  }));
}

export interface PracticeRecommendation {
  player: PracticeDraftPlayer;
  reason: string;
}

export function getPicksUntilUserTurn(state: PracticeDraftState): number | null {
  if (state.completed) return null;
  for (let pick = state.currentPickNumber; pick <= state.totalPicks; pick += 1) {
    const idx = getTeamIndexForPick(pick, state.config.teamCount, state.config.format);
    if (state.teams[idx]?.isUser) {
      return pick - state.currentPickNumber;
    }
  }
  return null;
}

export function computeTeamCategoryProfile(
  team: PracticeDraftTeam | null,
  categories: readonly PracticeCategory[] = PRACTICE_NINE_CATEGORIES
): Record<PracticeCategoryKey, number> {
  const totals = Object.fromEntries(categories.map((cat) => [cat.key, 0])) as Record<
    PracticeCategoryKey,
    number
  >;
  if (!team) return totals;
  for (const pick of team.picks) {
    const zMap = pick.player.categoryZ;
    if (!zMap) continue;
    for (const cat of categories) {
      const z = zMap[cat.key];
      if (typeof z === 'number' && Number.isFinite(z)) {
        totals[cat.key] += z;
      }
    }
  }
  return totals;
}

export function computeRecommendedPicks(
  state: PracticeDraftState,
  allPlayers: readonly PracticeDraftPlayer[],
  team: PracticeDraftTeam | null,
  count = 3
): PracticeRecommendation[] {
  if (!team || state.completed) return [];
  const draftedSet = new Set(state.draftedPlayerIds);
  const fits = createAutoPickRosterFit(
    state.config.positionLimits,
    team.picks.map((pick) => pick.player.position)
  );
  const legal = allPlayers.filter((p) => !draftedSet.has(p.id) && fits(p.position));
  if (legal.length === 0) return [];

  const categories = practiceCategoriesOf(state.config);
  const profile = computeTeamCategoryProfile(team, categories);
  const weakestCats = [...categories].sort((a, b) => profile[a.key] - profile[b.key]).slice(0, 3);
  const lineCounts = countPrimaryLineCoverage(team);

  const scored = legal.slice(0, 40).map((player) => {
    const base = baseValueForPlayer(player, allPlayers.length);
    const eligibleLines = STARTING_LINES.filter((line) => positionSuitsSlot(player.position, line));
    const openLine = eligibleLines.find(
      (line) => lineCounts[line] < state.config.positionLimits[line]
    );
    const needBonus = openLine ? 0.8 : 0;

    let catBoost = 0;
    let bestCatShort: string | null = null;
    let bestCatZ = 0.5;
    if (team.picks.length > 0 && player.categoryZ) {
      for (const cat of weakestCats) {
        const z = player.categoryZ[cat.key];
        if (typeof z === 'number' && Number.isFinite(z) && z > 0) {
          catBoost += z * 0.35;
          if (z > bestCatZ) {
            bestCatZ = z;
            bestCatShort = cat.short;
          }
        }
      }
    }

    let reason = 'Best available value';
    if (bestCatShort && team.picks.length >= 2) {
      reason = `Boosts weak ${bestCatShort} (${openLine ?? player.position})`;
    } else if (openLine && openLine === 'RUC' && lineCounts.RUC === 0) {
      reason = 'Fills open RUC slot';
    } else if (eligibleLines.length > 1) {
      reason = `Dual-position (${player.position}) value`;
    } else if (openLine) {
      reason = `Fills open ${openLine} slot`;
    }

    return { player, score: base + needBonus + catBoost, reason };
  });

  scored.sort((a, b) => b.score - a.score || a.player.rank - b.player.rank);
  return scored.slice(0, count).map(({ player, reason }) => ({ player, reason }));
}

export interface PracticeCategoryRank {
  key: PracticeCategoryKey;
  short: string;
  label: string;
  totalZ: number;
  rank: number; // 1..teamCount
}

export interface PracticeReportCard {
  grade: string;
  overallRank: number;
  teamCount: number;
  categoryRanks: PracticeCategoryRank[];
  strongest: PracticeCategoryRank[];
  weakest: PracticeCategoryRank[];
}

export interface PracticeLeaguePreset {
  leagueId: string;
  leagueName: string;
  teamCount: number;
  positionLimits: DraftPositionLimits;
  format: PracticeDraftFormat;
  userDraftSlot?: number | null;
  categories?: readonly PracticeCategory[];
}

export interface PracticePositionalCliff {
  position: StartingLine;
  topPlayerName: string;
  dropZ: number;
  remainingInTier: number;
}

/**
 * Effective Z-score for a player after excluding any punted categories.
 * When `punted` is empty, returns the player's `overall`.
 */
export function getEffectiveOverall(
  player: PracticeDraftPlayer,
  punted: readonly PracticeCategoryKey[]
): number | null {
  if (player.overall === null || !Number.isFinite(player.overall)) return null;
  if (punted.length === 0) return player.overall;
  const zMap = player.categoryZ;
  if (!zMap) return player.overall;
  let total = 0;
  let counted = 0;
  for (const [key, z] of Object.entries(zMap)) {
    if (punted.includes(key as PracticeCategoryKey)) continue;
    if (typeof z === 'number' && Number.isFinite(z)) {
      total += z;
      counted += 1;
    }
  }
  return counted > 0 ? total : player.overall;
}

/**
 * Detects sharp positional tier drop-offs among currently available players so managers can
 * spot scarcity cliffs (e.g. elite rucks or forwards about to dry up).
 */
export function computePositionalCliffAlerts(
  state: PracticeDraftState,
  allPlayers: readonly PracticeDraftPlayer[],
  punted: readonly PracticeCategoryKey[] = []
): PracticePositionalCliff[] {
  if (state.completed) return [];
  const draftedSet = new Set(state.draftedPlayerIds);
  const available = allPlayers.filter((p) => !draftedSet.has(p.id));
  const alerts: PracticePositionalCliff[] = [];

  for (const line of STARTING_LINES) {
    const atLine = available
      .filter((p) => positionSuitsSlot(p.position, line))
      .map((p) => ({ player: p, z: getEffectiveOverall(p, punted) }))
      .filter((entry): entry is { player: PracticeDraftPlayer; z: number } => entry.z !== null)
      .sort((a, b) => b.z - a.z);

    if (atLine.length < 4) continue;
    const topZ = atLine[0].z;
    const fourthZ = atLine[3].z;
    const dropZ = topZ - fourthZ;
    if (dropZ >= 2.2) {
      const remainingInTier = atLine.filter((entry) => topZ - entry.z < 1.5).length;
      alerts.push({
        position: line,
        topPlayerName: atLine[0].player.name,
        dropZ: Number(dropZ.toFixed(1)),
        remainingInTier: Math.max(1, Math.min(3, remainingInTier)),
      });
    }
  }

  alerts.sort((a, b) => b.dropZ - a.dropZ);
  return alerts.slice(0, 2);
}

/**
 * Rewinds the draft back to the user's most recent pick (undoing that pick and any bot picks
 * made after it). Returns the original state unchanged if the user has not picked yet.
 */
export function undoToLastUserTurn(state: PracticeDraftState): PracticeDraftState {
  const userTeam = state.teams.find((t) => t.isUser);
  if (!userTeam || userTeam.picks.length === 0) return state;

  const lastUserPickNumber = userTeam.picks[userTeam.picks.length - 1].pickNumber;
  const keptPicks = state.picks.filter((p) => p.pickNumber < lastUserPickNumber);
  const keptPlayerIds = keptPicks.map((p) => p.player.id);
  const picksByTeam = new Map<string, PracticeDraftPick[]>();
  for (const pick of keptPicks) {
    const arr = picksByTeam.get(pick.teamId) ?? [];
    arr.push(pick);
    picksByTeam.set(pick.teamId, arr);
  }

  return {
    ...state,
    picks: keptPicks,
    draftedPlayerIds: keptPlayerIds,
    teams: state.teams.map((team) => ({
      ...team,
      picks: picksByTeam.get(team.id) ?? [],
    })),
    currentPickNumber: lastUserPickNumber,
    completed: false,
  };
}

export interface PracticeByeStackWarning {
  round: number;
  count: number;
  playerNames: string[];
}

/**
 * Flags mid-season bye rounds (rounds 11–16) where a team has 3 or more players out simultaneously.
 */
export function computeByeStackWarnings(team: PracticeDraftTeam | null): PracticeByeStackWarning[] {
  if (!team || team.picks.length < 3) return [];
  const byRound = new Map<number, string[]>();
  for (const pick of team.picks) {
    const byes = pick.player.byeRounds ?? [];
    for (const round of byes) {
      if (round < 11 || round > 16) continue;
      const list = byRound.get(round) ?? [];
      list.push(pick.player.name);
      byRound.set(round, list);
    }
  }
  return [...byRound.entries()]
    .filter(([, names]) => names.length >= 3)
    .map(([round, playerNames]) => ({ round, count: playerNames.length, playerNames }))
    .sort((a, b) => b.count - a.count || a.round - b.round);
}

export function buildPracticeDraftReportCard(state: PracticeDraftState): PracticeReportCard | null {
  const summaries = buildPracticeDraftSummary(state);
  const userSummary = summaries.find((s) => s.isUser);
  const userTeam = state.teams.find((t) => t.isUser);
  if (!userSummary || !userTeam) return null;

  const categories = practiceCategoriesOf(state.config);
  const profiles = state.teams.map((team) => ({
    teamId: team.id,
    profile: computeTeamCategoryProfile(team, categories),
  }));

  const categoryRanks: PracticeCategoryRank[] = categories.map((cat) => {
    const sorted = [...profiles].sort((a, b) => b.profile[cat.key] - a.profile[cat.key]);
    const rank = sorted.findIndex((entry) => entry.teamId === userTeam.id) + 1;
    const totalZ = profiles.find((entry) => entry.teamId === userTeam.id)?.profile[cat.key] ?? 0;
    return {
      key: cat.key,
      short: cat.short,
      label: cat.label,
      totalZ,
      rank: Math.max(1, rank),
    };
  });

  const percentile =
    state.teams.length > 1 ? 1 - (userSummary.rank - 1) / (state.teams.length - 1) : 1;
  let grade = 'B';
  if (userSummary.rank === 1) grade = 'A+';
  else if (percentile >= 0.85) grade = 'A';
  else if (percentile >= 0.7) grade = 'A-';
  else if (percentile >= 0.55) grade = 'B+';
  else if (percentile >= 0.4) grade = 'B';
  else if (percentile >= 0.25) grade = 'C+';
  else if (percentile >= 0.1) grade = 'C';
  else grade = 'D';

  const byRank = [...categoryRanks].sort((a, b) => a.rank - b.rank || b.totalZ - a.totalZ);
  return {
    grade,
    overallRank: userSummary.rank,
    teamCount: state.teams.length,
    categoryRanks,
    strongest: byRank.slice(0, 2),
    weakest: [...byRank].reverse().slice(0, 2),
  };
}
