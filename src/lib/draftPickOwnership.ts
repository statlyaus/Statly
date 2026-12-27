import { getDraftPickCoordinate, type DraftOrderType } from './draftOrder';

export interface DraftPickCoordinateKey {
  round: number;
  originalSlot: number;
}

export interface DraftPickOwnershipEntry extends DraftPickCoordinateKey {
  ownerMemberId: string;
}

export interface DraftOrderSlotMember {
  slot: number;
  memberId: string;
  teamName?: string;
}

export interface TeamOwnedDraftPick {
  overall: number;
  round: number;
  originalSlot: number;
  ownerMemberId: string;
  originalOwnerMemberId: string;
  isTraded: boolean;
}

export type DraftPickSwapResult =
  | { readonly ok: true; readonly ownerships: DraftPickOwnershipEntry[] }
  | { readonly ok: false; readonly error: string };

function pickKey(round: number, originalSlot: number): string {
  return `${round}:${originalSlot}`;
}

export function getDraftTotalRounds(totalPicks: number, teamCount: number): number {
  if (!Number.isInteger(totalPicks) || !Number.isInteger(teamCount) || teamCount <= 0) {
    return 0;
  }
  return Math.floor(Math.max(0, totalPicks) / teamCount);
}

/**
 * Resolves the member who owns `(round, originalSlot)`, applying any pre-draft pick swap override
 * and falling back to the original slot occupant when no override exists.
 */
export function resolvePickOwnerMemberId(
  round: number,
  originalSlot: number,
  slotToMemberId: ReadonlyMap<number, string>,
  ownerships?: ReadonlyArray<DraftPickOwnershipEntry> | null
): string | undefined {
  const override = ownerships?.find(
    (entry) => entry.round === round && entry.originalSlot === originalSlot
  );
  if (override) {
    return override.ownerMemberId;
  }
  return slotToMemberId.get(originalSlot);
}

/**
 * Lists every pick in a draft with its current owner and original slot owner, sorted by overall
 * pick number.
 */
export function buildAllDraftPicksWithOwnership(input: {
  draftType: DraftOrderType;
  totalRounds: number;
  order: ReadonlyArray<DraftOrderSlotMember>;
  ownerships?: ReadonlyArray<DraftPickOwnershipEntry> | null;
}): TeamOwnedDraftPick[] {
  const teamCount = input.order.length;
  if (teamCount === 0 || input.totalRounds <= 0) return [];

  const slotToMemberId = new Map(input.order.map((entry) => [entry.slot, entry.memberId]));
  const overrideByKey = new Map(
    (input.ownerships ?? []).map((entry) => [
      pickKey(entry.round, entry.originalSlot),
      entry.ownerMemberId,
    ])
  );

  const totalPicks = input.totalRounds * teamCount;
  const result: TeamOwnedDraftPick[] = [];
  for (let overall = 1; overall <= totalPicks; overall += 1) {
    const { round, slot } = getDraftPickCoordinate(input.draftType, overall, teamCount);
    const originalOwnerMemberId = slotToMemberId.get(slot);
    if (!originalOwnerMemberId) continue;
    const ownerMemberId = overrideByKey.get(pickKey(round, slot)) ?? originalOwnerMemberId;
    result.push({
      overall,
      round,
      originalSlot: slot,
      ownerMemberId,
      originalOwnerMemberId,
      isTraded: ownerMemberId !== originalOwnerMemberId,
    });
  }

  return result;
}

/**
 * Validates and applies an equal-count pre-draft pick swap between two distinct drafting teams.
 * Every team keeps the exact same total pick count (`totalRounds`), and picks that return to their
 * original slot owner are omitted from the returned minimal override list.
 */
export function applyDraftPickSwap(input: {
  order: ReadonlyArray<DraftOrderSlotMember>;
  totalRounds: number;
  currentOwnerships: ReadonlyArray<DraftPickOwnershipEntry>;
  fromMemberId: string;
  toMemberId: string;
  fromPicks: ReadonlyArray<DraftPickCoordinateKey>;
  toPicks: ReadonlyArray<DraftPickCoordinateKey>;
}): DraftPickSwapResult {
  const { order, totalRounds, currentOwnerships, fromMemberId, toMemberId, fromPicks, toPicks } =
    input;
  const teamCount = order.length;

  if (teamCount < 2 || totalRounds < 1) {
    return {
      ok: false,
      error: 'At least two drafting teams and one round are required to swap picks.',
    };
  }

  if (!fromMemberId || !toMemberId || fromMemberId === toMemberId) {
    return { ok: false, error: 'Choose two different teams to swap picks.' };
  }

  const validMemberIds = new Set(order.map((entry) => entry.memberId));
  if (!validMemberIds.has(fromMemberId) || !validMemberIds.has(toMemberId)) {
    return { ok: false, error: 'Both teams must be active drafters in the current draft order.' };
  }

  if (fromPicks.length === 0 || toPicks.length === 0) {
    return { ok: false, error: 'Select at least one pick from each team to swap.' };
  }

  if (fromPicks.length !== toPicks.length) {
    return {
      ok: false,
      error: 'Pick swaps must trade an equal number of picks so every team drafts a full squad.',
    };
  }

  const slotToMemberId = new Map(order.map((entry) => [entry.slot, entry.memberId]));
  const ownershipMap = new Map<string, string>();
  for (const entry of currentOwnerships) {
    if (
      Number.isInteger(entry.round) &&
      entry.round >= 1 &&
      entry.round <= totalRounds &&
      Number.isInteger(entry.originalSlot) &&
      slotToMemberId.has(entry.originalSlot) &&
      validMemberIds.has(entry.ownerMemberId)
    ) {
      ownershipMap.set(pickKey(entry.round, entry.originalSlot), entry.ownerMemberId);
    }
  }

  const seenKeys = new Set<string>();
  const validateSide = (
    picks: ReadonlyArray<DraftPickCoordinateKey>,
    expectedOwnerId: string
  ): string | null => {
    for (const pick of picks) {
      if (
        !Number.isInteger(pick.round) ||
        pick.round < 1 ||
        pick.round > totalRounds ||
        !Number.isInteger(pick.originalSlot) ||
        !slotToMemberId.has(pick.originalSlot)
      ) {
        return `Pick round ${pick.round}, slot ${pick.originalSlot} is outside this draft.`;
      }

      const key = pickKey(pick.round, pick.originalSlot);
      if (seenKeys.has(key)) {
        return 'Each pick can only appear once in a swap.';
      }
      seenKeys.add(key);

      const currentOwnerId = ownershipMap.get(key) ?? slotToMemberId.get(pick.originalSlot);
      if (currentOwnerId !== expectedOwnerId) {
        return `Round ${pick.round} (slot ${pick.originalSlot}) is not currently owned by that team.`;
      }
    }
    return null;
  };

  const fromError = validateSide(fromPicks, fromMemberId);
  if (fromError) return { ok: false, error: fromError };

  const toError = validateSide(toPicks, toMemberId);
  if (toError) return { ok: false, error: toError };

  for (const pick of fromPicks) {
    ownershipMap.set(pickKey(pick.round, pick.originalSlot), toMemberId);
  }
  for (const pick of toPicks) {
    ownershipMap.set(pickKey(pick.round, pick.originalSlot), fromMemberId);
  }

  // Canonicalize: omit any pick owned by its original slot occupant.
  const nextOwnerships: DraftPickOwnershipEntry[] = [];
  for (const [key, ownerMemberId] of ownershipMap.entries()) {
    const [roundStr, slotStr] = key.split(':');
    const round = Number(roundStr);
    const originalSlot = Number(slotStr);
    const originalOwner = slotToMemberId.get(originalSlot);
    if (originalOwner && ownerMemberId !== originalOwner) {
      nextOwnerships.push({ round, originalSlot, ownerMemberId });
    }
  }

  nextOwnerships.sort((a, b) => a.round - b.round || a.originalSlot - b.originalSlot);
  return { ok: true, ownerships: nextOwnerships };
}
