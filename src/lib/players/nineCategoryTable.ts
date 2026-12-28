import { FANTASY_CATEGORIES, REAL_DATA_NINE_CATEGORY_PRESET } from '@/types/fantasyCategories';

/** The position filter and category columns the Players and Rankings tables share. */
export const PLAYER_POSITION_OPTIONS = ['DEF', 'MID', 'RUC', 'FWD'] as const;

export function matchesPositionFilter(
  position: string | null | undefined,
  positionFilter: string
): boolean {
  if (!positionFilter || positionFilter === 'ALL') return true;
  if (!position) return false;
  return position
    .toUpperCase()
    .split(/[/,\s]+/)
    .includes(positionFilter.toUpperCase());
}

export const PLAYERS_CATEGORY_COLUMNS = REAL_DATA_NINE_CATEGORY_PRESET.map((key) => ({
  key,
  label: FANTASY_CATEGORIES[key].label,
  shortLabel: FANTASY_CATEGORIES[key].shortLabel ?? FANTASY_CATEGORIES[key].label,
}));
