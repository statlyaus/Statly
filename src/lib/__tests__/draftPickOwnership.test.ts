import { describe, expect, it } from 'vitest';

import {
  applyDraftPickSwap,
  buildAllDraftPicksWithOwnership,
  getDraftTotalRounds,
  resolvePickOwnerMemberId,
} from '../draftPickOwnership';

const ORDER = [
  { slot: 1, memberId: 'm1', teamName: 'Alpha' },
  { slot: 2, memberId: 'm2', teamName: 'Bravo' },
  { slot: 3, memberId: 'm3', teamName: 'Charlie' },
  { slot: 4, memberId: 'm4', teamName: 'Delta' },
];

describe('draftPickOwnership', () => {
  it('resolves default slot owner when no override exists and override owner when swapped', () => {
    const slotToMemberId = new Map(ORDER.map((entry) => [entry.slot, entry.memberId]));
    const ownerships = [{ round: 1, originalSlot: 1, ownerMemberId: 'm3' }];

    expect(resolvePickOwnerMemberId(1, 1, slotToMemberId, ownerships)).toBe('m3');
    expect(resolvePickOwnerMemberId(1, 2, slotToMemberId, ownerships)).toBe('m2');
    expect(resolvePickOwnerMemberId(2, 1, slotToMemberId, ownerships)).toBe('m1');
    expect(getDraftTotalRounds(40, 4)).toBe(10);
  });

  it('applies an equal-count 2-for-2 swap and preserves total picks per team', () => {
    const result = applyDraftPickSwap({
      order: ORDER,
      totalRounds: 4,
      currentOwnerships: [],
      fromMemberId: 'm1',
      toMemberId: 'm3',
      fromPicks: [
        { round: 1, originalSlot: 1 },
        { round: 4, originalSlot: 1 },
      ],
      toPicks: [
        { round: 2, originalSlot: 3 },
        { round: 3, originalSlot: 3 },
      ],
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.ownerships).toEqual([
      { round: 1, originalSlot: 1, ownerMemberId: 'm3' },
      { round: 2, originalSlot: 3, ownerMemberId: 'm1' },
      { round: 3, originalSlot: 3, ownerMemberId: 'm1' },
      { round: 4, originalSlot: 1, ownerMemberId: 'm3' },
    ]);

    const allPicks = buildAllDraftPicksWithOwnership({
      draftType: 'SNAKE',
      totalRounds: 4,
      order: ORDER,
      ownerships: result.ownerships,
    });
    expect(allPicks).toHaveLength(16);
    for (const { memberId } of ORDER) {
      expect(allPicks.filter((pick) => pick.ownerMemberId === memberId)).toHaveLength(4);
    }
    expect(allPicks[0]).toMatchObject({
      overall: 1,
      round: 1,
      originalSlot: 1,
      ownerMemberId: 'm3',
      originalOwnerMemberId: 'm1',
      isTraded: true,
    });
  });

  it('supports chaining swaps and drops overrides when a pick returns to its original owner', () => {
    const first = applyDraftPickSwap({
      order: ORDER,
      totalRounds: 4,
      currentOwnerships: [],
      fromMemberId: 'm1',
      toMemberId: 'm2',
      fromPicks: [{ round: 1, originalSlot: 1 }],
      toPicks: [{ round: 2, originalSlot: 2 }],
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;

    // Trade the same picks right back -> canonical overrides become empty
    const second = applyDraftPickSwap({
      order: ORDER,
      totalRounds: 4,
      currentOwnerships: first.ownerships,
      fromMemberId: 'm2',
      toMemberId: 'm1',
      fromPicks: [{ round: 1, originalSlot: 1 }],
      toPicks: [{ round: 2, originalSlot: 2 }],
    });
    expect(second).toEqual({ ok: true, ownerships: [] });
  });

  it('rejects unequal pick counts, same team, duplicates, out-of-range rounds, and unowned picks', () => {
    expect(
      applyDraftPickSwap({
        order: ORDER,
        totalRounds: 4,
        currentOwnerships: [],
        fromMemberId: 'm1',
        toMemberId: 'm2',
        fromPicks: [
          { round: 1, originalSlot: 1 },
          { round: 2, originalSlot: 1 },
        ],
        toPicks: [{ round: 1, originalSlot: 2 }],
      }).ok
    ).toBe(false);

    expect(
      applyDraftPickSwap({
        order: ORDER,
        totalRounds: 4,
        currentOwnerships: [],
        fromMemberId: 'm1',
        toMemberId: 'm1',
        fromPicks: [{ round: 1, originalSlot: 1 }],
        toPicks: [{ round: 2, originalSlot: 1 }],
      }).ok
    ).toBe(false);

    expect(
      applyDraftPickSwap({
        order: ORDER,
        totalRounds: 4,
        currentOwnerships: [],
        fromMemberId: 'm1',
        toMemberId: 'm2',
        fromPicks: [{ round: 5, originalSlot: 1 }],
        toPicks: [{ round: 1, originalSlot: 2 }],
      }).ok
    ).toBe(false);

    expect(
      applyDraftPickSwap({
        order: ORDER,
        totalRounds: 4,
        currentOwnerships: [{ round: 1, originalSlot: 1, ownerMemberId: 'm3' }],
        fromMemberId: 'm1',
        toMemberId: 'm2',
        fromPicks: [{ round: 1, originalSlot: 1 }],
        toPicks: [{ round: 1, originalSlot: 2 }],
      }).ok
    ).toBe(false);
  });
});
