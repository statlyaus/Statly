import { getDraftPickCoordinate, type DraftOrderType } from './draftOrder';
import { resolvePickOwnerMemberId, type DraftPickOwnershipEntry } from './draftPickOwnership';
import type { DraftPositionLimits } from './draftSettings';
import { createAutoPickRosterFit } from '@/server/draft/domain/autoPickRosterFit';

export const MIN_KEEPER_COUNT = 0;
export const MAX_KEEPER_COUNT = 22;

export function isValidKeeperCount(
  value: unknown,
  maxRosterSpots = MAX_KEEPER_COUNT
): value is number {
  const cap = Math.max(MIN_KEEPER_COUNT, Math.min(MAX_KEEPER_COUNT, Math.floor(maxRosterSpots)));
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= MIN_KEEPER_COUNT &&
    value <= cap
  );
}

export function isKeeperDeadlinePassed(
  keeperLockAt: Date | string | null | undefined,
  now: Date = new Date()
): boolean {
  if (!keeperLockAt) return false;
  const lockDate = keeperLockAt instanceof Date ? keeperLockAt : new Date(keeperLockAt);
  if (Number.isNaN(lockDate.getTime())) return false;
  return now.getTime() >= lockDate.getTime();
}

export type KeeperSelectionValidation =
  | { readonly ok: true; readonly playerIds: string[] }
  | { readonly ok: false; readonly error: string };

/**
 * Validates one team's submitted keeper list against the league's keeper cap, the team's prior
 * season eligible pool, and the league's positional roster limits.
 */
export function validateKeeperSelections(input: {
  playerIds: readonly string[];
  eligiblePlayerIds: ReadonlySet<string>;
  keeperCount: number;
  positionLimits: DraftPositionLimits;
  playerPositionsById: ReadonlyMap<string, string | null>;
}): KeeperSelectionValidation {
  if (input.keeperCount <= 0) {
    if (input.playerIds.length > 0) {
      return { ok: false, error: 'Keepers are disabled for this league.' };
    }
    return { ok: true, playerIds: [] };
  }

  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const rawId of input.playerIds) {
    const id = String(rawId).trim();
    if (!id) continue;
    if (seen.has(id)) {
      return { ok: false, error: 'Each player can only be kept once.' };
    }
    seen.add(id);
    uniqueIds.push(id);
  }

  if (uniqueIds.length > input.keeperCount) {
    return {
      ok: false,
      error: `You can keep at most ${input.keeperCount} ${input.keeperCount === 1 ? 'player' : 'players'} this season.`,
    };
  }

  const keptPositions: (string | null)[] = [];
  for (const playerId of uniqueIds) {
    if (!input.eligiblePlayerIds.has(playerId)) {
      return {
        ok: false,
        error: 'Only active players from your previous season roster can be kept.',
      };
    }

    const position = input.playerPositionsById.get(playerId) ?? null;
    const fits = createAutoPickRosterFit(input.positionLimits, keptPositions);
    if (!fits(position)) {
      return {
        ok: false,
        error: 'Your selected keepers exceed this league’s roster position limits.',
      };
    }
    keptPositions.push(position);
  }

  return { ok: true, playerIds: uniqueIds };
}

export interface PlannedKeeperPick {
  overall: number;
  round: number;
  slot: number;
  memberId: string;
  playerId: string;
}

export interface KeeperDraftPlan {
  assignments: PlannedKeeperPick[];
  firstOpenOverall: number;
  isDraftComplete: boolean;
}

/**
 * Assigns each drafting team's locked keepers to its earliest owned pick slots across
 * `1..totalPicks`, respecting snake/linear order, pre-draft pick swaps, active player status,
 * duplicate protection, and positional roster limits.
 */
export function planKeeperDraftPicks(input: {
  draftType: DraftOrderType;
  totalPicks: number;
  participants: ReadonlyArray<{ slot: number; memberId: string }>;
  pickOwnerships?: ReadonlyArray<DraftPickOwnershipEntry> | null;
  keepersByMemberId: ReadonlyMap<string, readonly string[]>;
  keeperCount: number;
  positionLimits: DraftPositionLimits;
  playerPositionsById: ReadonlyMap<string, string | null>;
}): KeeperDraftPlan {
  const teamCount = input.participants.length;
  if (teamCount === 0 || input.totalPicks <= 0 || input.keeperCount <= 0) {
    return {
      assignments: [],
      firstOpenOverall: 1,
      isDraftComplete: input.totalPicks <= 0,
    };
  }

  const slotToMemberId = new Map(input.participants.map((p) => [p.slot, p.memberId]));
  const remainingByMember = new Map<string, string[]>();
  const keptPositionsByMember = new Map<string, (string | null)[]>();

  for (const participant of input.participants) {
    const rawKeepers = input.keepersByMemberId.get(participant.memberId) ?? [];
    remainingByMember.set(participant.memberId, rawKeepers.slice(0, input.keeperCount));
    keptPositionsByMember.set(participant.memberId, []);
  }

  const assignedPlayers = new Set<string>();
  const assignments: PlannedKeeperPick[] = [];
  const filledOveralls = new Set<number>();

  for (let overall = 1; overall <= input.totalPicks; overall += 1) {
    const { round, slot } = getDraftPickCoordinate(input.draftType, overall, teamCount);
    const ownerMemberId = resolvePickOwnerMemberId(
      round,
      slot,
      slotToMemberId,
      input.pickOwnerships
    );
    if (!ownerMemberId) continue;

    const queue = remainingByMember.get(ownerMemberId);
    if (!queue || queue.length === 0) continue;

    const positions = keptPositionsByMember.get(ownerMemberId) ?? [];
    const fits = createAutoPickRosterFit(input.positionLimits, positions);

    // Pop the next valid, unassigned keeper that fits the team's roster limits.
    let chosenPlayerId: string | null = null;
    while (queue.length > 0) {
      const candidateId = queue.shift()!;
      if (assignedPlayers.has(candidateId)) continue;
      if (!input.playerPositionsById.has(candidateId)) continue;
      const position = input.playerPositionsById.get(candidateId) ?? null;
      if (!fits(position)) continue;
      chosenPlayerId = candidateId;
      positions.push(position);
      break;
    }

    if (chosenPlayerId) {
      assignedPlayers.add(chosenPlayerId);
      filledOveralls.add(overall);
      assignments.push({
        overall,
        round,
        slot,
        memberId: ownerMemberId,
        playerId: chosenPlayerId,
      });
    }
  }

  let firstOpenOverall = 1;
  while (firstOpenOverall <= input.totalPicks && filledOveralls.has(firstOpenOverall)) {
    firstOpenOverall += 1;
  }

  return {
    assignments,
    firstOpenOverall,
    isDraftComplete: firstOpenOverall > input.totalPicks,
  };
}
