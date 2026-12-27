import {
  compareFreeAgents,
  listFreeAgentPositions,
  matchesFreeAgentFilters,
  readFreeAgentSort,
  readFreeAgentSortDir,
  type FreeAgentCategoryDirection,
  type RankedFreeAgent,
} from '@/lib/waivers/freeAgentOrder';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

export interface AvailablePlayerPageInput {
  limit: number;
  cursor?: string;
  search?: string;
  position?: string;
  availability?: string;
  minGames?: number;
  sort?: string;
  sortDir?: string;
  focusCategories?: readonly FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>>;
  requestedPlayerId?: string;
}

export interface AvailablePlayerPage<T> {
  page: T[];
  nextCursor: string | null;
  /** Players matching the search and position, on every page. */
  total: number;
  /** Every available player, whatever the search and position. */
  poolSize: number;
  positions: string[];
}

/**
 * One page of a league's available waiver players. The search, position and sort apply to every
 * available player before paging, so the first page is the best of the whole pool. A deep-linked
 * player (the player page's "Waiver claim" link) is put first on the first page when he is
 * available but beyond it, so the claim form can select him.
 */
export function pageAvailablePlayers<T extends RankedFreeAgent>(
  players: readonly T[],
  input: AvailablePlayerPageInput
): AvailablePlayerPage<T> {
  const sort = readFreeAgentSort(input.sort);
  const sortDir = readFreeAgentSortDir(input.sortDir, sort);
  const matching = players
    .filter((player) => matchesFreeAgentFilters(player, input))
    .sort(
      compareFreeAgents(sort, {
        sortDir,
        focusCategories: input.focusCategories,
        categoryDirections: input.categoryDirections,
      })
    );
  const start = input.cursor ? pageStart(matching, input.cursor) : 0;
  const page = matching.slice(start, start + input.limit);
  const end = start + page.length;
  const last = page.at(-1);
  const nextCursor = last && end < matching.length ? `${last.id}@${end}` : null;

  if (!input.cursor && input.requestedPlayerId) {
    const requested = matching.find((player) => player.id === input.requestedPlayerId);
    if (requested && !page.includes(requested)) page.unshift(requested);
  }
  return {
    page,
    nextCursor,
    total: matching.length,
    poolSize: players.length,
    positions: listFreeAgentPositions(players),
  };
}

/**
 * The cursor is the last player shown and how many came before the next page. When he has since
 * been rostered everyone behind him moved up one, so the next page starts one earlier.
 */
function pageStart(players: readonly RankedFreeAgent[], cursor: string): number {
  const separator = cursor.lastIndexOf('@');
  // A page open since before the list was ranked sends an id alone. Its rows were in id order, so
  // it starts again; the page drops the players it already has.
  if (separator < 0) return 0;
  const lastId = cursor.slice(0, separator);
  const shown = players.findIndex((player) => player.id === lastId);
  if (shown >= 0) return shown + 1;
  const position = Number.parseInt(cursor.slice(separator + 1), 10);
  return Number.isFinite(position) ? Math.max(0, position - 1) : 0;
}
