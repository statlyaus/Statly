import { DraftDirection, DraftStatus } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import { buildDraftRoomSequence } from '@/lib/draftRoomSequencing';
import { buildNextDraftState, findNextUnfilledPick } from '@/server/draft/domain/draftRules';
import type { DraftAggregate } from '@/server/draft/domain/draftTypes';

const PARTICIPANTS = [
  { memberId: 'm1', userId: 'u1', slot: 1, displayName: 'Alpha', role: 'OWNER' },
  { memberId: 'm2', userId: 'u2', slot: 2, displayName: 'Bravo', role: 'MEMBER' },
  { memberId: 'm3', userId: 'u3', slot: 3, displayName: 'Charlie', role: 'MEMBER' },
];

function makeDraft(overrides: Partial<DraftAggregate> = {}): DraftAggregate {
  return {
    id: 'draft-1',
    leagueId: 'league-1',
    seasonId: 'season-2',
    status: DraftStatus.LIVE,
    currentPick: 2,
    totalPicks: 6,
    round: 1,
    direction: DraftDirection.FORWARD,
    startedAt: new Date('2026-03-01T00:00:00Z'),
    completedAt: null,
    pickStartedAt: new Date('2026-03-01T00:00:00Z'),
    pickDeadlineAt: new Date('2026-03-01T00:02:00Z'),
    pausedRemainingSeconds: null,
    clockDurationSeconds: 120,
    schedulingVersion: 1,
    eventSequence: 1,
    participants: PARTICIPANTS,
    managerUserIds: ['u1'],
    settings: {
      rosterSize: 2,
      benchSize: 0,
      pickSeconds: 120,
      keeperCount: 2,
      selectedCategories: ['DISPOSALS'],
      draftType: 'SNAKE',
    },
    picks: [],
    pickOwnerships: [],
    ...overrides,
  };
}

describe('draftRules and sequencing with pre-assigned keeper picks', () => {
  it('skips over pre-assigned keeper picks when advancing draft state', () => {
    expect(findNextUnfilledPick(2, 6, new Set([1, 2, 3, 4]))).toBe(5);
    expect(findNextUnfilledPick(5, 6, new Set([1, 2, 3, 4, 5, 6]))).toBe(7);

    // Picks 1, 3, 4 are pre-filled keepers; live pick 2 is being made now -> next open pick is 5
    const draft = makeDraft({
      currentPick: 2,
      picks: [
        {
          id: 'pk1',
          overall: 1,
          round: 1,
          slot: 1,
          memberId: 'm1',
          playerId: 'p1',
          auto: false,
          isKeeper: true,
        },
        {
          id: 'pk3',
          overall: 3,
          round: 1,
          slot: 3,
          memberId: 'm3',
          playerId: 'p3',
          auto: false,
          isKeeper: true,
        },
        {
          id: 'pk4',
          overall: 4,
          round: 2,
          slot: 3,
          memberId: 'm3',
          playerId: 'p4',
          auto: false,
          isKeeper: true,
        },
      ],
    });

    const next = buildNextDraftState(draft);
    expect(next).toEqual({
      nextPick: 5,
      isComplete: false,
      nextStatus: DraftStatus.LIVE,
      nextRound: 2,
      nextDirection: DraftDirection.REVERSE,
    });
  });

  it('skips pre-filled keeper picks when computing nextUserPick in buildDraftRoomSequence', () => {
    // Pick 1 (slot 1) and Pick 4 (slot 3, round 2) are keepers. Current pick is 2 (slot 2).
    // Slot 3 kept Pick 3 and Pick 4, so slot 3 has no more upcoming picks in a 6-pick draft;
    // Slot 1 kept Pick 1, so slot 1's next live pick is Pick 6!
    const sequence = buildDraftRoomSequence({
      currentPick: 2,
      totalPicks: 6,
      participants: [
        { slot: 1, member: { id: 'm1', userId: 'u1', displayName: 'Alpha', teamName: 'Alpha' } },
        { slot: 2, member: { id: 'm2', userId: 'u2', displayName: 'Bravo', teamName: 'Bravo' } },
        {
          slot: 3,
          member: { id: 'm3', userId: 'u3', displayName: 'Charlie', teamName: 'Charlie' },
        },
      ],
      picks: [
        {
          id: 'pk1',
          overall: 1,
          round: 1,
          slot: 1,
          isKeeper: true,
          player: { id: 'p1', name: 'Sam Taylor', position: 'DEF', club: 'GWS' },
        },
        {
          id: 'pk3',
          overall: 3,
          round: 1,
          slot: 3,
          isKeeper: true,
          player: { id: 'p3', name: 'Luke Ryan', position: 'DEF', club: 'FRE' },
        },
        {
          id: 'pk4',
          overall: 4,
          round: 2,
          slot: 3,
          isKeeper: true,
          player: { id: 'p4', name: 'Tom Green', position: 'MID', club: 'GWS' },
        },
      ],
      yourSlot: 3,
      draftType: 'SNAKE',
    });

    expect(sequence.nextUserPick).toBeNull();
    expect(sequence.slots.find((slot) => slot.overall === 1)?.isKeeper).toBe(true);
  });
});
