import { describe, expect, it } from 'vitest';

import {
  isKeeperDeadlinePassed,
  isValidKeeperCount,
  planKeeperDraftPicks,
  validateKeeperSelections,
} from '../keeperRules';

const LIMITS = { DEF: 2, MID: 2, RUC: 1, FWD: 2, BENCH: 1 };

describe('keeperRules', () => {
  it('validates keeper count bounds and lock deadlines', () => {
    expect(isValidKeeperCount(0, 22)).toBe(true);
    expect(isValidKeeperCount(5, 22)).toBe(true);
    expect(isValidKeeperCount(23, 25)).toBe(false);
    expect(isValidKeeperCount(10, 8)).toBe(false);
    expect(isValidKeeperCount(-1, 22)).toBe(false);
    expect(isValidKeeperCount(1.5, 22)).toBe(false);

    const now = new Date('2026-03-10T12:00:00Z');
    expect(isKeeperDeadlinePassed(null, now)).toBe(false);
    expect(isKeeperDeadlinePassed('2026-03-10T13:00:00Z', now)).toBe(false);
    expect(isKeeperDeadlinePassed('2026-03-10T12:00:00Z', now)).toBe(true);
  });

  it('validates keeper selections against cap, eligibility, duplicates, and position limits', () => {
    const eligible = new Set(['p1', 'p2', 'p3', 'p4']);
    const positions = new Map<string, string | null>([
      ['p1', 'RUC'],
      ['p2', 'RUC'],
      ['p3', 'RUC'],
      ['p4', 'MID'],
    ]);

    // 2 rucks fit (1 RUC + 1 BENCH)
    expect(
      validateKeeperSelections({
        playerIds: ['p1', 'p2'],
        eligiblePlayerIds: eligible,
        keeperCount: 3,
        positionLimits: LIMITS,
        playerPositionsById: positions,
      })
    ).toEqual({ ok: true, playerIds: ['p1', 'p2'] });

    // 3 rucks exceed 1 RUC + 1 BENCH
    expect(
      validateKeeperSelections({
        playerIds: ['p1', 'p2', 'p3'],
        eligiblePlayerIds: eligible,
        keeperCount: 3,
        positionLimits: LIMITS,
        playerPositionsById: positions,
      }).ok
    ).toBe(false);

    // Over keeper count
    expect(
      validateKeeperSelections({
        playerIds: ['p1', 'p2', 'p4'],
        eligiblePlayerIds: eligible,
        keeperCount: 2,
        positionLimits: LIMITS,
        playerPositionsById: positions,
      }).ok
    ).toBe(false);

    // Ineligible player
    expect(
      validateKeeperSelections({
        playerIds: ['p-other'],
        eligiblePlayerIds: eligible,
        keeperCount: 2,
        positionLimits: LIMITS,
        playerPositionsById: positions,
      }).ok
    ).toBe(false);
  });

  it('assigns uneven keepers to each team earliest owned picks (honouring traded picks) and finds first open overall', () => {
    const participants = [
      { slot: 1, memberId: 'm1' },
      { slot: 2, memberId: 'm2' },
      { slot: 3, memberId: 'm3' },
    ];
    // m1 traded Round 1 Slot 1 to m3 for Round 2 Slot 3 (Pick 4 in snake)
    const ownerships = [
      { round: 1, originalSlot: 1, ownerMemberId: 'm3' },
      { round: 2, originalSlot: 3, ownerMemberId: 'm1' },
    ];
    const keepersByMemberId = new Map<string, readonly string[]>([
      ['m1', ['k1']], // keeps 1 -> earliest owned pick is Pick 4 (R2 S3 via m3)
      ['m2', []], // keeps 0 -> Pick 2 is first open pick!
      ['m3', ['k3a', 'k3b']], // keeps 2 -> Pick 1 (R1 S1 via m1) and Pick 3 (R1 S3)
    ]);
    const positions = new Map<string, string | null>([
      ['k1', 'MID'],
      ['k3a', 'DEF'],
      ['k3b', 'FWD'],
    ]);

    const plan = planKeeperDraftPicks({
      draftType: 'SNAKE',
      totalPicks: 9,
      participants,
      pickOwnerships: ownerships,
      keepersByMemberId,
      keeperCount: 2,
      positionLimits: LIMITS,
      playerPositionsById: positions,
    });

    expect(plan.assignments).toEqual([
      { overall: 1, round: 1, slot: 1, memberId: 'm3', playerId: 'k3a' },
      { overall: 3, round: 1, slot: 3, memberId: 'm3', playerId: 'k3b' },
      { overall: 4, round: 2, slot: 3, memberId: 'm1', playerId: 'k1' },
    ]);
    expect(plan.firstOpenOverall).toBe(2);
    expect(plan.isDraftComplete).toBe(false);
  });

  it('marks draft complete when keepers fill every pick slot', () => {
    const participants = [
      { slot: 1, memberId: 'm1' },
      { slot: 2, memberId: 'm2' },
    ];
    const plan = planKeeperDraftPicks({
      draftType: 'SNAKE',
      totalPicks: 2,
      participants,
      keepersByMemberId: new Map([
        ['m1', ['p1']],
        ['m2', ['p2']],
      ]),
      keeperCount: 1,
      positionLimits: { DEF: 1, MID: 0, RUC: 0, FWD: 0, BENCH: 0 },
      playerPositionsById: new Map([
        ['p1', 'DEF'],
        ['p2', 'DEF'],
      ]),
    });

    expect(plan.assignments).toHaveLength(2);
    expect(plan.firstOpenOverall).toBe(3);
    expect(plan.isDraftComplete).toBe(true);
  });
});
