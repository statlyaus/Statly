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

const NUMBER_FIELDS: Partial<
  Record<
    PlayerSortKey,
    | 'statlyZScore'
    | 'vorpScore'
    | 'gamesPlayed'
    | 'timeOnGroundPct'
    | 'yoyZDelta'
    | 'adp'
    | 'adpValueDelta'
  >
> = {
  statlyZ: 'statlyZScore',
  vorp: 'vorpScore',
  games: 'gamesPlayed',
  tog: 'timeOnGroundPct',
  yoy: 'yoyZDelta',
  adp: 'adp',
  adpDelta: 'adpValueDelta',
};

/** Best first unless reversed; missing values always sort last so blank rows never lead a column. */
export function sortDraftPlayers<T extends DraftPlayer>(
  players: readonly T[],
  sortBy: PlayerSortKey,
  categoryDirections: CategoryDirections = {},
  options: SortDraftPlayersOptions = {}
): T[] {
  const { reverse = false, statBasis = 'perGame' } = options;
  const category = sortBy.startsWith('category:')
    ? (sortBy.slice('category:'.length) as FantasyCategoryKey)
    : null;
  const field = NUMBER_FIELDS[sortBy];

  if (category || field) {
    const lowWins = category ? categoryDirections[category] === 'LOW_WINS' : field === 'adp';
    const lowFirst = lowWins !== reverse;

    const readNumber = (player: ProjectedResearchPlayer): number | null => {
      const source = statBasis === 'totals' ? (player.seasonTotals ?? player.stats) : player.stats;
      const value = category ? source?.[category] : field && player[field];
      return typeof value === 'number' && Number.isFinite(value) ? value : null;
    };

    return [...players].sort((a, b) => {
      const aValue = readNumber(a);
      const bValue = readNumber(b);
      if (aValue === null || bValue === null) {
        return Number(aValue === null) - Number(bValue === null) || a.name.localeCompare(b.name);
      }
      return (lowFirst ? aValue - bValue : bValue - aValue) || a.name.localeCompare(b.name);
    });
  }

  const textSort = sortBy as 'name' | 'position' | 'club';
  return [...players].sort((a, b) => {
    const comparison = a[textSort].localeCompare(b[textSort]);
    return (reverse ? -comparison : comparison) || a.name.localeCompare(b.name);
  });
}
