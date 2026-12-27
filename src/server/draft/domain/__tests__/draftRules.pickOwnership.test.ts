import { DraftDirection, DraftStatus } from '@prisma/client';
import { describe, expect, it } from 'vitest';

import { assertActorTurn, calculateDraftTurn } from '@/server/draft/domain/draftRules';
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
    status: DraftStatus.LIVE,
    currentPick: 1,
    totalPicks: 9,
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
      benchSize: 1,
      pickSeconds: 120,
      selectedCategories: ['DISPOSALS'],
      draftType: 'SNAKE',
    },
    picks: [],
    pickOwnerships: [],
    ...overrides,
  };
}

describe('draftRules with traded pick ownership', () => {
  it('routes round 1 slot 1 to the traded owner and keeps round 2 slot 1 with original owner', () => {
    const ownerships = [
      { round: 1, originalSlot: 1, ownerMemberId: 'm3' },
      { round: 2, originalSlot: 3, ownerMemberId: 'm1' },
    ];

    // Pick 1 = Round 1, Slot 1 -> owned by m3
    const pick1 = calculateDraftTurn('SNAKE', 1, PARTICIPANTS, ownerships);
    expect(pick1.round).toBe(1);
    expect(pick1.slot).toBe(1);
    expect(pick1.participant.memberId).toBe('m3');

    // Pick 4 = Round 2, Slot 3 (snake reverse) -> owned by m1
    const pick4 = calculateDraftTurn('SNAKE', 4, PARTICIPANTS, ownerships);
    expect(pick4.round).toBe(2);
    expect(pick4.slot).toBe(3);
    expect(pick4.participant.memberId).toBe('m1');

    // Pick 6 = Round 2, Slot 1 -> still owned by m1
    const pick6 = calculateDraftTurn('SNAKE', 6, PARTICIPANTS, ownerships);
    expect(pick6.round).toBe(2);
    expect(pick6.slot).toBe(1);
    expect(pick6.participant.memberId).toBe('m1');
  });

  it('enforces assertActorTurn against the traded pick owner rather than original slot holder', () => {
    const draft = makeDraft({
      currentPick: 1,
      pickOwnerships: [{ round: 1, originalSlot: 1, ownerMemberId: 'm3' }],
    });

    expect(() => assertActorTurn(draft, 'm1')).toThrow('bad_request:Not your turn to pick');
    const turn = assertActorTurn(draft, 'm3');
    expect(turn.participant.memberId).toBe('m3');
    expect(turn.slot).toBe(1);
  });
});
