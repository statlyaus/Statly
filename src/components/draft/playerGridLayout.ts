import type { FantasyCategoryKey } from '@/types/fantasyCategories';
import type { PlayerGridSortKey } from './PlayerGridControls';

export const PLAYER_COLUMN_WIDTH = 340;
export const Z_SCORE_COLUMN_WIDTH = 144;
export const GAMES_COLUMN_WIDTH = 68;
export const STAT_COLUMN_WIDTH = 88;
export const ACTIONS_COLUMN_WIDTH = 236;
// Below `sm` the identity and actions columns both stay pinned, so they must fit a 390px phone
// together; the Statly Z and stat columns scroll between them.
export const MOBILE_PLAYER_COLUMN_WIDTH = 136;
export const MOBILE_ACTIONS_COLUMN_WIDTH = 200;
export const FALLBACK_TABLE_VIEWPORT_HEIGHT = 680;
export const FALLBACK_VIRTUALIZED_ROW_HEIGHT = 112;
export const VIRTUALIZED_ROW_OVERSCAN = 6;
export const VIRTUALIZED_ROW_THRESHOLD = 120;

export interface VisibleRowRange {
  start: number;
  end: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
}

export function getCategorySortKey(category: FantasyCategoryKey): PlayerGridSortKey {
  return `category:${category}`;
}
