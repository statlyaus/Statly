import type { DraftPositionLimits } from '@/lib/draftSettings';
import { positionSuitsSlot } from '@/lib/leagues/lineupAutoFill';

type RosterSpot = 'DEF' | 'MID' | 'RUC' | 'FWD' | 'BENCH';

const POSITION_SPOTS = ['DEF', 'MID', 'RUC', 'FWD'] as const;

function buildSpots(limits: DraftPositionLimits): RosterSpot[] {
  return [...POSITION_SPOTS, 'BENCH' as const].flatMap((spot) =>
    Array.from({ length: Math.max(0, limits[spot]) }, () => spot)
  );
}

function suits(position: string | null, spot: RosterSpot) {
  return spot === 'BENCH' || positionSuitsSlot(position, spot);
}

/** Largest number of these players that can each hold a different roster spot (bipartite matching). */
function maxPlaced(positions: readonly (string | null)[], spots: readonly RosterSpot[]) {
  const holder = new Array<number>(spots.length).fill(-1);
  const tryPlace = (player: number, seen: boolean[]): boolean => {
    for (let spot = 0; spot < spots.length; spot += 1) {
      if (seen[spot] || !suits(positions[player], spots[spot])) continue;
      seen[spot] = true;
      if (holder[spot] === -1 || tryPlace(holder[spot], seen)) {
        holder[spot] = player;
        return true;
      }
    }
    return false;
  };
  let placed = 0;
  for (let player = 0; player < positions.length; player += 1) {
    if (tryPlace(player, new Array<boolean>(spots.length).fill(false))) placed += 1;
  }
  return placed;
}

/**
 * Returns a check for auto-pick: true when the team can still fit a player of that position, given
 * the players it has already drafted. Position spots take players listed in that position (dual
 * positions suit either) and the bench takes anyone, so a full position is fine while the bench
 * has room. Players already drafted that fit nowhere (the limits changed) do not block the check.
 */
export function createAutoPickRosterFit(
  limits: DraftPositionLimits,
  draftedPositions: readonly (string | null)[]
): (position: string | null) => boolean {
  const spots = buildSpots(limits);
  const alreadyPlaced = maxPlaced(draftedPositions, spots);
  const cache = new Map<string, boolean>();
  return (position) => {
    const key = position ?? '';
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const fits = maxPlaced([...draftedPositions, position], spots) > alreadyPlaced;
    cache.set(key, fits);
    return fits;
  };
}

const POSITION_NAMES: Record<(typeof POSITION_SPOTS)[number], string> = {
  DEF: 'defence',
  MID: 'midfield',
  RUC: 'ruck',
  FWD: 'forward',
};

/** The refusal for a manual pick of a player the team has no open roster spot for. */
export function noOpenRosterSpotMessage(position: string | null): string {
  const names = POSITION_SPOTS.filter((spot) => positionSuitsSlot(position, spot)).map(
    (spot) => POSITION_NAMES[spot]
  );
  return names.length > 0
    ? `No open roster spot for a ${names.join(' or ')} player`
    : 'No open roster spot for this player';
}
