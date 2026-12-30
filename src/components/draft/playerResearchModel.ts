import { roundTwoDecimals } from '@/lib/formatters';
import {
  describeClubChange,
  matchesPlayerMovementFilter,
  matchesPlayerPositionFilter,
  type AflLineupPosition,
  type PlayerMovementFilter,
  type PlayerPositionFilter,
} from '@/lib/players/positionChange';
import {
  computePositionalVorpMap,
  matchesByeRoundFilter,
  type ByeRoundFilter,
  type PositionalVorpConfig,
} from '@/lib/players/positionalVorp';
import { isAvoidWatchlistNote } from '@/lib/players/watchlistNotes';
import { getTeamName } from '@/lib/teamLogos';
import type { DraftPlayer, DraftPlayerSeasonSummary, ResearchLeagueStatus } from '@/types/draft';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

export type StatDisplayBasis = 'perGame' | 'totals';
export type OwnershipFilter = 'ALL' | ResearchLeagueStatus['kind'];

export const OWNERSHIP_OPTIONS: ReadonlyArray<{ value: OwnershipFilter; label: string }> = [
  { value: 'ALL', label: 'Everyone' },
  { value: 'free_agent', label: 'Free agents' },
  { value: 'waivers', label: 'On waivers' },
  { value: 'owned', label: 'Owned by other teams' },
  { value: 'yours', label: 'Your roster' },
];

export type ShortlistFilter = 'ALL' | 'WATCHLIST' | 'QUEUED' | 'HEALTHY' | 'HIDE_AVOID' | 'AVOID';

export interface ProjectedResearchPlayer extends DraftPlayer {
  /** Year-over-year Statly Z change vs `statsSeason - 1` when both seasons have games played. */
  yoyZDelta?: number | null;
  /** Prior season club when the player transferred clubs into their current AFL club. */
  previousClubForTransfer?: string | null;
  /** Positional Value Over Replacement Starter (`statlyZScore` minus replacement starter Z). */
  vorpScore?: number | null;
  /** Scarcest eligible AFL line driving `vorpScore`. */
  vorpPosition?: AflLineupPosition | null;
  /** 1-based scarcity-adjusted rank in the active pool. */
  vorpRank?: number | null;
  /** Positive when `adp > vorpRank` (value/steal vs consensus ADP); negative when overdrafted. */
  adpValueDelta?: number | null;
}

/**
 * Resolves the prior club to check for a club-change badge/filter on either projected or
 * unprojected `DraftPlayer` rows, without leaking a stale outer `seasonClub` onto 0-GP seasons.
 */
export function resolveTransferSourceClub(
  player: DraftPlayer & { previousClubForTransfer?: string | null }
): string | null | undefined {
  if (player.previousClubForTransfer !== undefined) {
    return player.previousClubForTransfer;
  }
  if (player.recentSeasons && player.recentSeasons.length > 0) {
    return resolvePreviousClubForTransfer(
      player,
      player.statsSeason ?? player.recentSeasons[0]?.season
    );
  }
  return player.seasonClub;
}

/**
 * True only when `nextSeason` and (if `availableSeasons` includes `nextSeason - 1`) its prior
 * YoY baseline season are both present in `recentSeasons`, preventing truncated 3-season windows
 * after an older `?statSeason` fetch from dropping YoY and club-transfer context.
 */
export function isSeasonCachedLocally(
  players: readonly DraftPlayer[],
  nextSeason: number,
  availableSeasons?: readonly number[]
): boolean {
  const hasTarget = players.some((player) =>
    player.recentSeasons?.some((entry) => entry.season === nextSeason)
  );
  if (!hasTarget) return false;

  const priorSeason = nextSeason - 1;
  if (availableSeasons && availableSeasons.includes(priorSeason)) {
    return players.some((player) =>
      player.recentSeasons?.some((entry) => entry.season === priorSeason)
    );
  }
  return true;
}

function computeEffectiveZScore(
  breakdown:
    ReadonlyArray<{ category: FantasyCategoryKey; value: number; zScore: number }> | undefined,
  fallbackScore: number | undefined,
  puntedSet: ReadonlySet<FantasyCategoryKey>
): number | undefined {
  if (puntedSet.size === 0) return fallbackScore;
  if (!breakdown || breakdown.length === 0) return fallbackScore;
  const total = breakdown
    .filter((entry) => !puntedSet.has(entry.category))
    .reduce((sum, entry) => sum + entry.zScore, 0);
  return roundTwoDecimals(total);
}

function findSeasonEntry(
  recentSeasons: readonly DraftPlayerSeasonSummary[] | undefined,
  season: number | null | undefined
): DraftPlayerSeasonSummary | undefined {
  if (!recentSeasons || typeof season !== 'number') return undefined;
  return recentSeasons.find((entry) => entry.season === season);
}

function resolvePreviousClubForTransfer(
  player: DraftPlayer,
  targetSeason: number | null | undefined
): string | null {
  const activeEntry = findSeasonEntry(player.recentSeasons, targetSeason);
  const seasonClub =
    activeEntry?.club ?? (targetSeason === player.statsSeason ? player.seasonClub : undefined);

  // Offseason transfer after the viewed season (e.g. played 2025 at Port Adelaide, now at Collingwood).
  const offseasonTransfer = describeClubChange(player.club, seasonClub);
  if (offseasonTransfer) return offseasonTransfer.previousClub;

  // Transfer entering the viewed season (e.g. viewing 2026: compare 2025 club against 2026 club).
  if (typeof targetSeason === 'number') {
    const priorEntry = findSeasonEntry(player.recentSeasons, targetSeason - 1);
    const clubInViewedSeason = seasonClub ?? player.club;
    const enteringSeasonTransfer = describeClubChange(clubInViewedSeason, priorEntry?.club);
    if (enteringSeasonTransfer) return enteringSeasonTransfer.previousClub;
  }

  return null;
}

/**
 * Projects players for the active research season and optional category punts, computing YoY
 * Statly Z trends, club-transfer context, and live positional VORP without a server round-trip.
 */
export function projectPlayersForResearch(
  players: readonly DraftPlayer[],
  options: {
    statSeason?: number | null;
    puntedCategories?: readonly FantasyCategoryKey[];
    vorpConfig?: PositionalVorpConfig;
    /** Optional full-pool baseline so search/position slicing does not distort VORP cut-offs. */
    vorpBaselinePlayers?: readonly DraftPlayer[];
  } = {}
): ProjectedResearchPlayer[] {
  const puntedSet = new Set<FantasyCategoryKey>(options.puntedCategories ?? []);

  const projectOne = (player: DraftPlayer): ProjectedResearchPlayer => {
    const requestedSeason = options.statSeason ?? player.statsSeason ?? null;
    const cachedSeason = findSeasonEntry(player.recentSeasons, requestedSeason);

    const {
      seasonClub: _outerSeasonClub,
      timeOnGroundPct: _outerTogPct,
      ...playerWithoutSeasonFields
    } = player;
    const baseForSeason: DraftPlayer =
      cachedSeason && requestedSeason !== null
        ? {
            ...playerWithoutSeasonFields,
            statsSeason: cachedSeason.season,
            ...(cachedSeason.club ? { seasonClub: cachedSeason.club } : {}),
            ...(cachedSeason.timeOnGroundPct !== undefined
              ? { timeOnGroundPct: cachedSeason.timeOnGroundPct }
              : {}),
            gamesPlayed: cachedSeason.gamesPlayed,
            stats: cachedSeason.stats,
            seasonTotals: cachedSeason.seasonTotals,
            statlyZScore: cachedSeason.statlyZScore,
            statlyZBreakdown: cachedSeason.statlyZBreakdown,
            statlyZMissingCategories: cachedSeason.statlyZMissingCategories,
          }
        : player;

    const effectiveZ = computeEffectiveZScore(
      baseForSeason.statlyZBreakdown,
      baseForSeason.statlyZScore,
      puntedSet
    );

    let yoyZDelta: number | null = null;
    const activeSeasonNumber = baseForSeason.statsSeason;
    if (
      typeof activeSeasonNumber === 'number' &&
      (baseForSeason.gamesPlayed ?? 0) > 0 &&
      typeof effectiveZ === 'number'
    ) {
      const previousSeasonEntry = findSeasonEntry(player.recentSeasons, activeSeasonNumber - 1);
      if (previousSeasonEntry && previousSeasonEntry.gamesPlayed > 0) {
        const previousZ = computeEffectiveZScore(
          previousSeasonEntry.statlyZBreakdown,
          previousSeasonEntry.statlyZScore,
          puntedSet
        );
        if (typeof previousZ === 'number') {
          yoyZDelta = roundTwoDecimals(effectiveZ - previousZ);
        }
      }
    }

    const previousClub = resolvePreviousClubForTransfer(player, activeSeasonNumber);

    return {
      ...baseForSeason,
      ...(typeof effectiveZ === 'number' ? { statlyZScore: effectiveZ } : {}),
      ...(yoyZDelta !== null ? { yoyZDelta } : {}),
      ...(previousClub !== null ? { previousClubForTransfer: previousClub } : {}),
    };
  };

  const projectedTarget = players.map(projectOne);
  const baselineProjected =
    options.vorpBaselinePlayers && options.vorpBaselinePlayers !== players
      ? options.vorpBaselinePlayers.map(projectOne)
      : projectedTarget;

  const vorpByPlayerId = computePositionalVorpMap(baselineProjected, options.vorpConfig);

  return projectedTarget.map((player) => {
    const vorp = vorpByPlayerId.get(player.id);
    if (!vorp) return player;
    return {
      ...player,
      vorpScore: vorp.vorpScore,
      vorpPosition: vorp.vorpPosition,
      vorpRank: vorp.poolRank,
      ...(vorp.adpValueDelta !== null ? { adpValueDelta: vorp.adpValueDelta } : {}),
    };
  });
}

export interface ResearchFilterCriteria {
  query?: string;
  positionFilter?: PlayerPositionFilter;
  clubFilter?: string;
  movementFilter?: PlayerMovementFilter;
  byeFilter?: ByeRoundFilter;
  minGames?: number;
  shortlistFilter?: ShortlistFilter;
  watchedIds?: ReadonlySet<string>;
  queuedIds?: ReadonlySet<string>;
  notesByPlayerId?: ReadonlyMap<string, string>;
}

function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterResearchPlayers<T extends ProjectedResearchPlayer>(
  players: readonly T[],
  criteria: ResearchFilterCriteria
): T[] {
  const normalizedQuery = normalizeSearchText(criteria.query);
  const positionFilter = criteria.positionFilter ?? 'ALL';
  const clubFilter = criteria.clubFilter ?? 'ALL';
  const movementFilter = criteria.movementFilter ?? 'ALL';
  const minGames = criteria.minGames ?? 0;
  const shortlistFilter = criteria.shortlistFilter ?? 'ALL';

  return players.filter((player) => {
    if (normalizedQuery) {
      const matchesText =
        normalizeSearchText(player.name).includes(normalizedQuery) ||
        normalizeSearchText(player.club).includes(normalizedQuery) ||
        normalizeSearchText(player.seasonClub).includes(normalizedQuery) ||
        normalizeSearchText(player.position).includes(normalizedQuery) ||
        normalizeSearchText(player.previousPosition).includes(normalizedQuery);
      if (!matchesText) return false;
    }

    if (!matchesPlayerPositionFilter(player.position, positionFilter)) {
      return false;
    }

    if (clubFilter !== 'ALL' && getTeamName(player.club) !== getTeamName(clubFilter)) {
      return false;
    }

    if (
      !matchesPlayerMovementFilter(
        {
          position: player.position,
          previousPosition: player.previousPosition,
          club: player.club,
          previousClub: resolveTransferSourceClub(player),
        },
        movementFilter
      )
    ) {
      return false;
    }

    if (minGames > 0 && (player.gamesPlayed ?? 0) < minGames) {
      return false;
    }

    if (!matchesByeRoundFilter(player.byeRounds, criteria.byeFilter)) {
      return false;
    }

    if (shortlistFilter === 'WATCHLIST' && !criteria.watchedIds?.has(player.id)) {
      return false;
    }
    if (shortlistFilter === 'QUEUED' && !criteria.queuedIds?.has(player.id)) {
      return false;
    }
    if (shortlistFilter === 'HEALTHY' && player.injuryStatus && player.injuryStatus !== 'healthy') {
      return false;
    }
    if (
      shortlistFilter === 'HIDE_AVOID' &&
      isAvoidWatchlistNote(criteria.notesByPlayerId?.get(player.id))
    ) {
      return false;
    }
    if (
      shortlistFilter === 'AVOID' &&
      !isAvoidWatchlistNote(criteria.notesByPlayerId?.get(player.id))
    ) {
      return false;
    }

    return true;
  });
}

export function formatSeasonOptionLabel(season: number, referenceYear?: number | null): string {
  const anchor = referenceYear ?? new Date().getFullYear();
  if (season === anchor) return `${season} (this year)`;
  if (season === anchor - 1) return `${season} (last year)`;
  if (season === anchor - 2) return `${season} (2 yrs ago)`;
  return String(season);
}

export function formatSeasonChipSubtitle(
  season: number,
  referenceYear?: number | null
): string | null {
  const anchor = referenceYear ?? new Date().getFullYear();
  if (season === anchor) return 'This year';
  if (season === anchor - 1) return 'Last year';
  if (season === anchor - 2) return '2 yrs ago';
  return null;
}
