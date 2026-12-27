import { DraftStatus } from '@prisma/client';

import { getDraftPickCoordinate } from '@/lib/draftOrder';
import { resolvePickOwnerMemberId, type DraftPickOwnershipEntry } from '@/lib/draftPickOwnership';

import type {
  DraftAggregate,
  DraftParticipantSnapshot,
  DraftTurn,
  DraftTypeValue,
} from './draftTypes';

function calculateTurn(
  draftType: DraftTypeValue,
  currentPick: number,
  participants: DraftParticipantSnapshot[],
  pickOwnerships?: ReadonlyArray<DraftPickOwnershipEntry> | null
): DraftTurn {
  const teamCount = participants.length;
  const coordinate = getDraftPickCoordinate(draftType, currentPick, teamCount);
  const { round, slot } = coordinate;
  const slotToMemberId = new Map(participants.map((item) => [item.slot, item.memberId]));
  const ownerMemberId = resolvePickOwnerMemberId(round, slot, slotToMemberId, pickOwnerships);
  const participant = ownerMemberId
    ? participants.find((item) => item.memberId === ownerMemberId)
    : undefined;
  if (!participant) {
    throw new Error(`Draft order is missing slot ${slot}`);
  }

  return {
    round,
    slot,
    direction: coordinate.direction,
    participant,
  };
}

export function calculateDraftTurn(
  draftType: DraftTypeValue,
  currentPick: number,
  participants: DraftParticipantSnapshot[],
  pickOwnerships?: ReadonlyArray<DraftPickOwnershipEntry> | null
): DraftTurn {
  return calculateTurn(draftType, currentPick, participants, pickOwnerships);
}

export function getRosterPickLimit(draft: DraftAggregate): number {
  return draft.settings.rosterSize + draft.settings.benchSize;
}

/**
 * The stored total, capped by the player pool when the draft was set up. The pick timers and replay
 * stop at the same number, so completion must too.
 */
export function getExpectedTotalPicks(draft: DraftAggregate): number {
  return draft.totalPicks;
}

export function assertDraftIsLive(draft: DraftAggregate): void {
  if (draft.status !== DraftStatus.LIVE) {
    throw new Error('bad_request:Draft is not active');
  }
}

export function assertCurrentPickIsOpen(draft: DraftAggregate): void {
  const expectedTotalPicks = getExpectedTotalPicks(draft);
  if (draft.currentPick > expectedTotalPicks) {
    throw new Error('bad_request:Draft is already complete');
  }
}

export function assertActorTurn(draft: DraftAggregate, memberId: string): DraftTurn {
  const turn = calculateDraftTurn(
    draft.settings.draftType,
    draft.currentPick,
    draft.participants,
    draft.pickOwnerships
  );
  if (turn.participant.memberId !== memberId) {
    throw new Error('bad_request:Not your turn to pick');
  }
  return turn;
}

/**
 * Returns the first overall pick number at or after `startOverall` that is not already filled
 * (e.g., by pre-assigned keeper picks), or `totalPicks + 1` once every slot is filled.
 */
export function findNextUnfilledPick(
  startOverall: number,
  totalPicks: number,
  filledOveralls: ReadonlySet<number>
): number {
  let candidate = Math.max(1, startOverall);
  while (candidate <= totalPicks && filledOveralls.has(candidate)) {
    candidate += 1;
  }
  return candidate;
}

export function buildNextDraftState(draft: DraftAggregate) {
  const expectedTotalPicks = getExpectedTotalPicks(draft);
  const filledOveralls = new Set(draft.picks.map((pick) => pick.overall));
  filledOveralls.add(draft.currentPick);
  const nextPick = findNextUnfilledPick(draft.currentPick + 1, expectedTotalPicks, filledOveralls);
  const isComplete = nextPick > expectedTotalPicks;

  if (isComplete) {
    return {
      nextPick,
      isComplete: true,
      nextStatus: DraftStatus.COMPLETED,
      nextRound: draft.round,
      nextDirection: draft.direction,
    } as const;
  }

  const nextTurn = calculateDraftTurn(
    draft.settings.draftType,
    nextPick,
    draft.participants,
    draft.pickOwnerships
  );
  return {
    nextPick,
    isComplete: false,
    nextStatus: DraftStatus.LIVE,
    nextRound: nextTurn.round,
    nextDirection: nextTurn.direction,
  } as const;
}
