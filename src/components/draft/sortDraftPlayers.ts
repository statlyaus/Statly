import type { DraftPlayer } from '@/types/draft';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { CategoryDirection } from '@/types/leagues';
import type { ProjectedResearchPlayer, StatDisplayBasis } from './playerResearchModel';

export type PlayerSortKey =
  | 'statlyZ'
  | 'vorp'
  | 'games'
  | 'tog'
  | 'yoy'
  | 'name'
  | 'position'
  | 'club'
  | 'adp'
  | 'adpDelta'
  | `category:${FantasyCategoryKey}`;

export type CategoryDirections = Partial<Record<FantasyCategoryKey, CategoryDirection>>;

export interface SortDraftPlayersOptions {
  reverse?: boolean;
  statBasis?: StatDisplayBasis;
}

function getCategorySortValue(
  player: DraftPlayer,
  category: FantasyCategoryKey,
  statBasis: StatDisplayBasis
): number | null {
  const source = statBasis === 'totals' ? (player.seasonTotals ?? player.stats) : player.stats;
  const value = source?.[category];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Best first unless reversed; missing values always sort last so blank rows never lead a column. */
function compareNullableScores(
  aValue: number | null,
  bValue: number | null,
  aName: string,
  bName: string,
  direction: CategoryDirection = 'HIGH_WINS',
  reverse = false
): number {
  if (aValue === null && bValue === null) return aName.localeCompare(bName);
  if (aValue === null) return 1;
  if (bValue === null) return -1;
  const baseDifference = direction === 'LOW_WINS' ? aValue - bValue : bValue - aValue;
  const difference = reverse ? -baseDifference : baseDifference;
  return difference || aName.localeCompare(bName);
}

export function sortDraftPlayers<T extends DraftPlayer>(
  players: readonly T[],
  sortBy: PlayerSortKey,
  categoryDirections: CategoryDirections = {},
  options: SortDraftPlayersOptions = {}
): T[] {
  const { reverse = false, statBasis = 'perGame' } = options;

  return [...players].sort((a, b) => {
    if (sortBy === 'statlyZ') {
      const aScore = typeof a.statlyZScore === 'number' ? a.statlyZScore : null;
      const bScore = typeof b.statlyZScore === 'number' ? b.statlyZScore : null;
      return compareNullableScores(aScore, bScore, a.name, b.name, 'HIGH_WINS', reverse);
    }

    if (sortBy === 'vorp') {
      const aVorp =
        typeof (a as ProjectedResearchPlayer).vorpScore === 'number'
          ? ((a as ProjectedResearchPlayer).vorpScore ?? null)
          : null;
      const bVorp =
        typeof (b as ProjectedResearchPlayer).vorpScore === 'number'
          ? ((b as ProjectedResearchPlayer).vorpScore ?? null)
          : null;
      return compareNullableScores(aVorp, bVorp, a.name, b.name, 'HIGH_WINS', reverse);
    }

    if (sortBy === 'games') {
      const aGames = typeof a.gamesPlayed === 'number' ? a.gamesPlayed : null;
      const bGames = typeof b.gamesPlayed === 'number' ? b.gamesPlayed : null;
      return compareNullableScores(aGames, bGames, a.name, b.name, 'HIGH_WINS', reverse);
    }

    if (sortBy === 'tog') {
      const aTog =
        typeof a.timeOnGroundPct === 'number' && Number.isFinite(a.timeOnGroundPct)
          ? a.timeOnGroundPct
          : null;
      const bTog =
        typeof b.timeOnGroundPct === 'number' && Number.isFinite(b.timeOnGroundPct)
          ? b.timeOnGroundPct
          : null;
      return compareNullableScores(aTog, bTog, a.name, b.name, 'HIGH_WINS', reverse);
    }

    if (sortBy === 'yoy') {
      const aYoy =
        typeof (a as ProjectedResearchPlayer).yoyZDelta === 'number'
          ? ((a as ProjectedResearchPlayer).yoyZDelta ?? null)
          : null;
      const bYoy =
        typeof (b as ProjectedResearchPlayer).yoyZDelta === 'number'
          ? ((b as ProjectedResearchPlayer).yoyZDelta ?? null)
          : null;
      return compareNullableScores(aYoy, bYoy, a.name, b.name, 'HIGH_WINS', reverse);
    }

    if (sortBy === 'adp') {
      const aAdp = typeof a.adp === 'number' && Number.isFinite(a.adp) ? a.adp : null;
      const bAdp = typeof b.adp === 'number' && Number.isFinite(b.adp) ? b.adp : null;
      return compareNullableScores(aAdp, bAdp, a.name, b.name, 'LOW_WINS', reverse);
    }

    if (sortBy === 'adpDelta') {
      const aDelta =
        typeof (a as ProjectedResearchPlayer).adpValueDelta === 'number'
          ? ((a as ProjectedResearchPlayer).adpValueDelta ?? null)
          : null;
      const bDelta =
        typeof (b as ProjectedResearchPlayer).adpValueDelta === 'number'
          ? ((b as ProjectedResearchPlayer).adpValueDelta ?? null)
          : null;
      return compareNullableScores(aDelta, bDelta, a.name, b.name, 'HIGH_WINS', reverse);
    }

    if (sortBy.startsWith('category:')) {
      const category = sortBy.slice('category:'.length) as FantasyCategoryKey;
      return compareNullableScores(
        getCategorySortValue(a, category, statBasis),
        getCategorySortValue(b, category, statBasis),
        a.name,
        b.name,
        categoryDirections[category],
        reverse
      );
    }

    const textSort = sortBy as 'name' | 'position' | 'club';
    const comparison = a[textSort].localeCompare(b[textSort]);
    return (reverse ? -comparison : comparison) || a.name.localeCompare(b.name);
  });
}
