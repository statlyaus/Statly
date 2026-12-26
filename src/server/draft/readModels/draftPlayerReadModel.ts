import type { Prisma } from '@prisma/client';

import { ratioImpacts, type RatioTotals } from '@/lib/players/ratioStats';
import { readSeasonRatioTotals, readSeasonTotalValue } from '@/lib/players/readPerGameValue';
import type { DraftPlayerSeasonSummary } from '@/types/draft';
import {
  categoryAggregation,
  FANTASY_CATEGORY_KEYS,
  normalizeFantasyCategoryKeys,
  type FantasyCategoryKey,
  type PlayerStats,
} from '@/types/fantasyCategories';
import type { Player } from '@/types/players';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import type { CategoryDirection } from '@/server/leagues/scoringTypes';
import { listSeasonStatPlayers, listStatSeasons } from '@/server/players/playerPoolReadModel';
import {
  getLeaguePlayerStatSeasonOptions,
  projectLeaguePlayerStatLine,
  readPlayerSeasonStatAverage,
} from '@/server/players/readModels/leaguePlayerStatReadModel';

type DraftPlayerStatsProjection = {
  avgPoints?: number;
  averagePoints?: number;
  fantasyPoints?: number;
  seasonClub?: string;
  gamesPlayed: number;
  timeOnGroundPct?: number;
  statsSeason: number;
  availableStatSeasons: number[];
  stats: Partial<PlayerStats>;
  seasonTotals?: Partial<PlayerStats>;
  ratioTotals: CategoryRatioTotals;
};

/** What a ratio category (DE%) is scored from; its percentage alone hides how many disposals. */
type CategoryRatioTotals = Partial<Record<FantasyCategoryKey, RatioTotals>>;

export type StatlyZPlayerInput = {
  id: string;
  stats?: Partial<PlayerStats> | null;
  ratioTotals?: CategoryRatioTotals;
};

type StatlyZBreakdownEntry = {
  category: FantasyCategoryKey;
  value: number;
  zScore: number;
};

type StatlyZScore = {
  score: number;
  breakdown: StatlyZBreakdownEntry[];
  missingCategories: FantasyCategoryKey[];
};

export type AvailableDraftPlayerSource = {
  id: string;
  name: string;
  position: string;
  previousPosition?: string | null;
  club: string;
  adp?: number;
  adpDraftCount?: number;
  rosteredPct?: number;
  byeRounds?: number[];
  injuryStatus?: 'healthy' | 'questionable' | 'injured' | 'out';
  injuryDetail?: string;
  injuryReturn?: string;
};

export type DraftPlayerStatsLookup = ReturnType<typeof buildDraftPlayerStatsLookup>;
export type DraftStatSeasonOptions = {
  selectedSeason: number;
  availableSeasons: number[];
};

export function parseSelectedCategories(raw: unknown): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(raw, []);
}

function roundStat(value: number): number {
  return Math.round(value * 10) / 10;
}

function roundStatlyZ(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function validSelectedCategories(
  selectedCategories: readonly (FantasyCategoryKey | string)[]
): FantasyCategoryKey[] {
  return normalizeFantasyCategoryKeys(selectedCategories, []);
}

function readFinitePlayerStat(
  player: StatlyZPlayerInput,
  category: FantasyCategoryKey
): number | null {
  const value = player.stats?.[category];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/**
 * How each player's figure in a category is measured against the pool: a counting category by its
 * per-game value, a ratio category by volume, as Rankings scores it.
 */
function readScoredValues(
  players: readonly StatlyZPlayerInput[],
  category: FantasyCategoryKey
): (player: StatlyZPlayerInput) => number | null {
  if (categoryAggregation(category).kind !== 'ratio') {
    return (player) => readFinitePlayerStat(player, category);
  }
  const totalsOf = (player: StatlyZPlayerInput) => player.ratioTotals?.[category];
  const impacts = ratioImpacts(players.flatMap((player) => totalsOf(player) ?? []));
  return (player) => {
    const totals = totalsOf(player);
    return totals && impacts ? impacts.impactOf(totals) : null;
  };
}

export function calculateStatlyZScores(
  players: readonly StatlyZPlayerInput[],
  selectedCategories: readonly (FantasyCategoryKey | string)[],
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>> | null
): Map<string, StatlyZScore> {
  const categories = validSelectedCategories(selectedCategories);
  // The league's direction decides the sign: a high value in a LOW_WINS category lowers the score.
  const directions = normalizeCategoryDirections(categories, categoryDirections);
  const categoryStats = new Map<FantasyCategoryKey, { mean: number; stdDev: number }>();
  const scoredValues = new Map(
    categories.map((category) => [category, readScoredValues(players, category)] as const)
  );

  for (const category of categories) {
    const values = players
      .map((player) => scoredValues.get(category)?.(player) ?? null)
      .filter((value): value is number => value !== null);

    if (values.length === 0) {
      categoryStats.set(category, { mean: 0, stdDev: 0 });
      continue;
    }

    const mean = values.reduce((total, value) => total + value, 0) / values.length;
    const variance =
      values.reduce((total, value) => total + (value - mean) ** 2, 0) / values.length;

    categoryStats.set(category, { mean, stdDev: Math.sqrt(variance) });
  }

  return new Map(
    players.map((player) => {
      const breakdown: StatlyZBreakdownEntry[] = [];
      const missingCategories: FantasyCategoryKey[] = [];
      let score = 0;

      for (const category of categories) {
        const value = readFinitePlayerStat(player, category);
        const scored = scoredValues.get(category)?.(player) ?? null;

        if (value === null || scored === null) {
          missingCategories.push(category);
          continue;
        }

        const stats = categoryStats.get(category);
        const rawZScore = stats && stats.stdDev !== 0 ? (scored - stats.mean) / stats.stdDev : 0;
        const zScore = directions[category] === 'LOW_WINS' ? -rawZScore : rawZScore;
        const roundedZScore = roundStatlyZ(zScore);

        score += zScore;
        breakdown.push({ category, value, zScore: roundedZScore });
      }

      return [
        player.id,
        {
          score: roundStatlyZ(score),
          breakdown,
          missingCategories,
        },
      ];
    })
  );
}

function projectDraftPlayerStats(
  player: Player,
  requestedSeason?: number | null
): DraftPlayerStatsProjection | null {
  const seasonOptions = getLeaguePlayerStatSeasonOptions([player], requestedSeason);
  const selectedSeason = requestedSeason ?? seasonOptions.selectedSeason;
  const seasonSource = player.statsBySeason?.[String(selectedSeason)];
  if (!seasonSource || seasonSource.games <= 0) return null;

  const statLine = projectLeaguePlayerStatLine(player, FANTASY_CATEGORY_KEYS, selectedSeason);
  const stats: Partial<PlayerStats> = {};
  const seasonTotals: Partial<PlayerStats> = {};

  for (const key of FANTASY_CATEGORY_KEYS) {
    const value = statLine.values[key];
    if (typeof value === 'number' && Number.isFinite(value)) stats[key] = roundStat(value);

    const totalValue = readSeasonTotalValue(seasonSource, key);
    if (typeof totalValue === 'number' && Number.isFinite(totalValue)) {
      seasonTotals[key] = roundStat(totalValue);
    }
  }

  if (Object.keys(stats).length === 0) return null;

  const ratioTotals: CategoryRatioTotals = {};
  for (const key of FANTASY_CATEGORY_KEYS) {
    const totals = readSeasonRatioTotals(seasonSource, key);
    if (totals) ratioTotals[key] = totals;
  }

  const averageFantasyPoints = readPlayerSeasonStatAverage(seasonSource, ['aflFantasy']);
  const score = averageFantasyPoints === null ? null : roundStat(averageFantasyPoints);
  const averageTogPct = readPlayerSeasonStatAverage(seasonSource, [
    'timeOnGroundPct',
    'time_on_ground_percentage',
    'tog_pct',
  ]);
  const timeOnGroundPct =
    averageTogPct !== null && averageTogPct > 0 ? roundStat(averageTogPct) : undefined;

  return {
    ...(score === null
      ? {}
      : {
          avgPoints: score,
          averagePoints: score,
          fantasyPoints: score,
        }),
    ...(seasonSource.club ? { seasonClub: seasonSource.club } : {}),
    ...(timeOnGroundPct !== undefined ? { timeOnGroundPct } : {}),
    gamesPlayed: statLine.gamesPlayed,
    statsSeason: selectedSeason,
    availableStatSeasons: seasonOptions.availableSeasons,
    stats,
    seasonTotals,
    ratioTotals,
  };
}

/**
 * Draft stat projections keyed on the canonical `Player.id`. The stored stats and the draft pool
 * share that id, so a player gets only their own stats: never a namesake's by name or club.
 */
export function buildDraftPlayerStatsLookup(
  players: Player[],
  options: { season?: number | null } = {}
) {
  const byId = new Map<string, DraftPlayerStatsProjection>();
  for (const player of players) {
    const projection = projectDraftPlayerStats(player, options.season);
    if (projection) byId.set(player.id, projection);
  }
  return { byId };
}

/** The draft's stat season: the requested one when stored, else the newest stored season. */
export async function loadDraftStatSeasonOptions(
  requestedSeason?: number | null
): Promise<DraftStatSeasonOptions> {
  const availableSeasons = await listStatSeasons();
  const selectedSeason =
    requestedSeason && availableSeasons.includes(requestedSeason)
      ? requestedSeason
      : (availableSeasons[0] ?? new Date().getFullYear());
  return { selectedSeason, availableSeasons };
}

const DRAFT_PLAYER_STATS_CACHE_TTL_MS = 60_000;
const statsLookupCache = new Map<
  string,
  { expiresAt: number; promise: Promise<DraftPlayerStatsLookup> }
>();

/**
 * One season's stored stats (default the newest), read once for the whole draft pool. Inside a
 * transaction pass `client`, so the read does not wait on a second pool connection.
 * When called on the default Prisma client outside tests, results are cached in-process for 60s
 * so concurrent `/api/drafts/[id]/players` and `autoPick` calls don't re-scan `PlayerSeasonStat`.
 */
export async function loadDraftPlayerStatsLookup(
  options: { season?: number | null } = {},
  client?: Pick<Prisma.TransactionClient, 'playerSeasonStat'>
): Promise<DraftPlayerStatsLookup> {
  const canCache = client === undefined && process.env.NODE_ENV !== 'test';
  const cacheKey =
    options.season === undefined || options.season === null ? 'latest' : String(options.season);
  const now = Date.now();

  if (canCache) {
    const cached = statsLookupCache.get(cacheKey);
    if (cached && cached.expiresAt > now) {
      return cached.promise;
    }
  }

  const load = (async () => {
    const season = options.season ?? (await listStatSeasons(client))[0] ?? null;
    return buildDraftPlayerStatsLookup(await listSeasonStatPlayers({ season }, client), { season });
  })();

  if (canCache) {
    statsLookupCache.set(cacheKey, {
      expiresAt: now + DRAFT_PLAYER_STATS_CACHE_TTL_MS,
      promise: load,
    });
    load.catch(() => {
      const current = statsLookupCache.get(cacheKey);
      if (current?.promise === load) statsLookupCache.delete(cacheKey);
    });
  }

  return load;
}

export function buildAvailableDraftPlayer(
  player: AvailableDraftPlayerSource,
  statsLookup: DraftPlayerStatsLookup | null
) {
  return {
    id: player.id,
    name: player.name,
    position: player.position,
    ...(player.previousPosition !== undefined ? { previousPosition: player.previousPosition } : {}),
    ...(player.adp !== undefined ? { adp: player.adp } : {}),
    ...(player.adpDraftCount !== undefined ? { adpDraftCount: player.adpDraftCount } : {}),
    ...(player.rosteredPct !== undefined ? { rosteredPct: player.rosteredPct } : {}),
    ...(player.byeRounds && player.byeRounds.length > 0 ? { byeRounds: player.byeRounds } : {}),
    ...(player.injuryStatus ? { injuryStatus: player.injuryStatus } : {}),
    ...(player.injuryDetail ? { injuryDetail: player.injuryDetail } : {}),
    ...(player.injuryReturn ? { injuryReturn: player.injuryReturn } : {}),
    club: player.club,
    isAvailable: true,
    // Kept as an undefined compatibility field until roster and waiver adapters stop reading it.
    statsTotal: undefined,
    ...statsLookup?.byId.get(player.id),
  };
}

/**
 * Up to 3 seasons including `selectedSeason` (and `selectedSeason - 1` when stored, for YoY),
 * reusing the primary lookup so single-season callers make no extra reads.
 */
export async function loadRecentDraftSeasonLookups(options: {
  selectedSeason: number;
  availableSeasons: readonly number[];
  primaryLookup: DraftPlayerStatsLookup | null;
}): Promise<{
  recentSeasonYears: number[];
  lookupsBySeason: Map<number, DraftPlayerStatsLookup | null>;
}> {
  const priorSeason = options.selectedSeason - 1;
  const prioritized = [
    options.selectedSeason,
    ...(options.availableSeasons.includes(priorSeason) ? [priorSeason] : []),
    ...options.availableSeasons,
  ];
  const recentSeasonYears = Array.from(new Set(prioritized))
    .filter((season) => Number.isInteger(season) && season > 0)
    .slice(0, 3)
    .sort((a, b) => b - a);

  const lookupsBySeason = new Map<number, DraftPlayerStatsLookup | null>();
  lookupsBySeason.set(options.selectedSeason, options.primaryLookup);

  const extraSeasons = recentSeasonYears.filter((season) => season !== options.selectedSeason);
  if (extraSeasons.length > 0) {
    const extraLookups = await Promise.all(
      extraSeasons.map(async (season) => {
        try {
          return [season, await loadDraftPlayerStatsLookup({ season })] as const;
        } catch {
          return [season, null] as const;
        }
      })
    );
    for (const [season, lookup] of extraLookups) {
      lookupsBySeason.set(season, lookup);
    }
  }

  return { recentSeasonYears, lookupsBySeason };
}

export function buildMultiSeasonPlayerSummaries(input: {
  cohortPlayers: readonly AvailableDraftPlayerSource[];
  targetPlayerIds?: ReadonlySet<string>;
  recentSeasonYears: readonly number[];
  lookupsBySeason: ReadonlyMap<number, DraftPlayerStatsLookup | null>;
  selectedCategories: readonly (FantasyCategoryKey | string)[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, CategoryDirection>> | null;
}): Map<string, DraftPlayerSeasonSummary[]> {
  const categories = validSelectedCategories(input.selectedCategories);
  const summariesByPlayerId = new Map<string, DraftPlayerSeasonSummary[]>();

  for (const season of input.recentSeasonYears) {
    const lookup = input.lookupsBySeason.get(season) ?? null;
    const seasonCohort = input.cohortPlayers.map((player) =>
      buildAvailableDraftPlayer(player, lookup)
    );
    const zScores = calculateStatlyZScores(seasonCohort, categories, input.categoryDirections);

    for (const player of input.cohortPlayers) {
      if (input.targetPlayerIds && !input.targetPlayerIds.has(player.id)) continue;
      const projection = lookup?.byId.get(player.id);
      const zScore = zScores.get(player.id);
      const list = summariesByPlayerId.get(player.id) ?? [];
      list.push({
        season,
        ...(projection?.seasonClub ? { club: projection.seasonClub } : {}),
        ...(projection?.timeOnGroundPct !== undefined
          ? { timeOnGroundPct: projection.timeOnGroundPct }
          : {}),
        gamesPlayed: projection?.gamesPlayed ?? 0,
        stats: projection?.stats ?? {},
        seasonTotals: projection?.seasonTotals ?? {},
        statlyZScore: zScore?.score ?? 0,
        statlyZBreakdown: zScore?.breakdown ?? [],
        statlyZMissingCategories: zScore?.missingCategories ?? categories,
      });
      summariesByPlayerId.set(player.id, list);
    }
  }

  return summariesByPlayerId;
}
