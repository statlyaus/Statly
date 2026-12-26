/**
 * How free agents are searched, filtered by position and ranked. The server uses it over the whole
 * pool before paging and the waivers page over the rows it has loaded, so both agree on the order.
 */
export const FREE_AGENT_SORTS = ['statlyZ', 'name', 'position', 'club'] as const;
export type FreeAgentSort = (typeof FREE_AGENT_SORTS)[number];

export interface RankedFreeAgent {
  id: string;
  name: string;
  club?: string | null;
  position?: string | null;
  /** Missing when he has no stats in the league's categories; 0 is an average player. */
  statlyZScore?: number | null;
}

export function readFreeAgentSort(value: string | null | undefined): FreeAgentSort {
  return FREE_AGENT_SORTS.find((sort) => sort === value) ?? 'statlyZ';
}

/** "DEF/MID" is both DEF and MID. */
function splitPositions(position: string | null | undefined): string[] {
  return (position ?? '')
    .split('/')
    .map((part) => part.trim().toUpperCase())
    .filter(Boolean);
}

export function listFreeAgentPositions(players: readonly RankedFreeAgent[]): string[] {
  return [...new Set(players.flatMap((player) => splitPositions(player.position)))].sort();
}

export function matchesFreeAgentFilters(
  player: RankedFreeAgent,
  filters: { search?: string; position?: string }
): boolean {
  const search = filters.search?.trim().toLowerCase() ?? '';
  const position = filters.position ?? 'ALL';
  return (
    (position === 'ALL' || splitPositions(player.position).includes(position)) &&
    [player.name, player.club, player.position].some((value) =>
      (value ?? '').toLowerCase().includes(search)
    )
  );
}

function compareStatlyZ(left?: number | null, right?: number | null): number {
  if (left == null || right == null) return Number(left == null) - Number(right == null);
  return right - left;
}

/**
 * Best Statly Z first with players who have no stats last, or A to Z; ties fall back to name, then
 * id, so a page boundary never moves.
 */
export function compareFreeAgents(
  sort: FreeAgentSort
): (left: RankedFreeAgent, right: RankedFreeAgent) => number {
  return (left, right) => {
    const byKey =
      sort === 'statlyZ'
        ? compareStatlyZ(left.statlyZScore, right.statlyZScore)
        : sort === 'name'
          ? 0
          : (left[sort] || 'ZZZ').localeCompare(right[sort] || 'ZZZ');
    return byKey || left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
  };
}
