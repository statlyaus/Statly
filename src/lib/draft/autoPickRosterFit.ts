import type { DraftPositionLimits } from '@/lib/draftSettings';
import { positionSuitsSlot } from '@/lib/leagues/lineupAutoFill';

export type RosterSpot = 'DEF' | 'MID' | 'RUC' | 'FWD' | 'BENCH';

export type StartingRosterSpot = 'DEF' | 'MID' | 'RUC' | 'FWD';

const POSITION_SPOTS: readonly StartingRosterSpot[] = ['DEF', 'MID', 'RUC', 'FWD'];

export interface RosterSlotAllocation {
  counts: Record<RosterSpot, number>;
  assignments: (RosterSpot | null)[];
  unfilledPositions: StartingRosterSpot[];
  benchFull: boolean;
}

function buildSpots(limits: DraftPositionLimits): RosterSpot[] {
  return [...POSITION_SPOTS, 'BENCH' as const].flatMap((spot) =>
    Array.from({ length: Math.max(0, limits[spot]) }, () => spot)
  );
}

function suits(position: string | null, spot: RosterSpot) {
  return spot === 'BENCH' || positionSuitsSlot(position, spot);
}

/** Maximum bipartite matching of players to spots. Returns spot holder array (-1 = empty). */
function matchPlayersToSpots(
  positions: readonly (string | null)[],
  spots: readonly RosterSpot[]
): number[] {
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
  for (let player = 0; player < positions.length; player += 1) {
    tryPlace(player, new Array<boolean>(spots.length).fill(false));
  }
  return holder;
}

/** Largest number of these players that can each hold a different roster spot (bipartite matching). */
function maxPlaced(positions: readonly (string | null)[], spots: readonly RosterSpot[]) {
  return matchPlayersToSpots(positions, spots).filter((player) => player !== -1).length;
}

/**
 * Assigns drafted players to starting position spots first (using maximum bipartite matching so
 * dual-position players flex to keep positions filled), then spills any remaining players into
 * BENCH spots up to the bench limit.
 */
export function assignRosterSpots(
  limits: DraftPositionLimits,
  draftedPositions: readonly (string | null)[]
): RosterSlotAllocation {
  const startingSpots: StartingRosterSpot[] = POSITION_SPOTS.flatMap((spot) =>
    Array.from({ length: Math.max(0, limits[spot]) }, () => spot)
  );
  const holder = matchPlayersToSpots(draftedPositions, startingSpots);
  const assignments = new Array<RosterSpot | null>(draftedPositions.length).fill(null);

  for (let spotIndex = 0; spotIndex < holder.length; spotIndex += 1) {
    const playerIndex = holder[spotIndex];
    if (playerIndex !== -1) {
      assignments[playerIndex] = startingSpots[spotIndex];
    }
  }

  const benchLimit = Math.max(0, limits.BENCH);
  let benchUsed = 0;
  for (let playerIndex = 0; playerIndex < assignments.length; playerIndex += 1) {
    if (assignments[playerIndex] === null && benchUsed < benchLimit) {
      assignments[playerIndex] = 'BENCH';
      benchUsed += 1;
    }
  }

  const counts: Record<RosterSpot, number> = { DEF: 0, MID: 0, RUC: 0, FWD: 0, BENCH: 0 };
  for (const spot of assignments) {
    if (spot) counts[spot] += 1;
  }

  const unfilledPositions = POSITION_SPOTS.filter(
    (spot) => counts[spot] < Math.max(0, limits[spot])
  );
  const benchFull = counts.BENCH >= benchLimit;

  return { counts, assignments, unfilledPositions, benchFull };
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
