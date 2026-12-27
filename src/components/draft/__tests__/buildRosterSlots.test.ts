import { describe, expect, it } from 'vitest';

import {
  buildRosterSlots,
  formatRosterSlotFillSummary,
  summarizeRosterSlotFill,
} from '@/components/draft/unifiedDraftRoomHelpers';
import type { DraftPick } from '@/types/draft';

function makePick(
  overall: number,
  id: string,
  name: string,
  position: string,
  memberId = 'member-1'
): DraftPick {
  return {
    id: `pick-${overall}`,
    overall,
    round: 1,
    slot: overall,
    auto: false,
    madeAt: new Date('2026-03-01T00:00:00.000Z'),
    member: {
      id: memberId,
      userId: memberId === 'member-1' ? 'user-1' : 'user-2',
      displayName: 'Test Coach',
      teamName: 'Test Team',
    },
    player: {
      id,
      name,
      club: 'Collingwood',
      position,
      isAvailable: false,
    },
  } as DraftPick;
}

describe('buildRosterSlots v2 positionLimits fallback and DPP flexing', () => {
  it('builds real DEF, MID, RUC, FWD, and Bench slots from positionLimits when v2 settings.startingLineup is empty', () => {
    const slots = buildRosterSlots({
      settings: {
        startingLineup: {},
        benchSize: 0,
      },
      positionLimits: {
        DEF: 2,
        MID: 3,
        RUC: 1,
        FWD: 2,
        BENCH: 2,
      },
      picks: [
        makePick(1, 'p-daicos', 'Nick Daicos', 'DEF/MID'),
        makePick(2, 'p-cripps', 'Patrick Cripps', 'MID'),
        makePick(3, 'p-other', 'Max Gawn', 'RUC', 'member-2'),
      ],
      userMemberId: 'member-1',
      userId: 'user-1',
      fallbackRosterSize: 10,
    });

    expect(slots.map((slot) => slot.label)).toEqual([
      'DEF 1',
      'DEF 2',
      'MID 1',
      'MID 2',
      'MID 3',
      'RUC 1',
      'FWD 1',
      'FWD 2',
      'Bench 1',
      'Bench 2',
    ]);
    expect(slots.some((slot) => slot.label.startsWith('Roster '))).toBe(false);

    const summary = summarizeRosterSlotFill(slots);
    expect(summary).toEqual([
      { key: 'DEF', label: 'DEF', filled: 1, total: 2 },
      { key: 'MID', label: 'MID', filled: 1, total: 3 },
      { key: 'RUC', label: 'RUC', filled: 0, total: 1 },
      { key: 'FWD', label: 'FWD', filled: 0, total: 2 },
      { key: 'BENCH', label: 'Bench', filled: 0, total: 2 },
    ]);
    expect(formatRosterSlotFillSummary(slots)).toBe(
      'DEF 1/2 · MID 1/3 · RUC 0/1 · FWD 0/2 · Bench 0/2'
    );
  });

  it('flexes an earlier dual-position pick into an open line when a single-position pick arrives', () => {
    const slots = buildRosterSlots({
      settings: { startingLineup: {}, benchSize: 0 },
      positionLimits: { DEF: 1, MID: 1, RUC: 0, FWD: 0, BENCH: 1 },
      picks: [
        makePick(1, 'p-dual', 'Nick Daicos', 'DEF/MID'),
        makePick(2, 'p-def', 'Jeremy McGovern', 'DEF'),
      ],
      userMemberId: 'member-1',
      userId: 'user-1',
      fallbackRosterSize: 3,
    });

    const byId = Object.fromEntries(slots.map((slot) => [slot.id, slot.player?.id ?? null]));
    expect(byId['starter-DEF-1']).toBe('p-def');
    expect(byId['starter-MID-1']).toBe('p-dual');
    expect(byId['bench-1']).toBeNull();
  });

  it('returns an empty positional summary when only generic fallback Roster slots exist', () => {
    const slots = buildRosterSlots({
      settings: { startingLineup: {}, benchSize: 0 },
      positionLimits: null,
      picks: [],
      userMemberId: 'member-1',
      userId: 'user-1',
      fallbackRosterSize: 4,
    });

    expect(slots.map((slot) => slot.label)).toEqual([
      'Roster 1',
      'Roster 2',
      'Roster 3',
      'Roster 4',
    ]);
    expect(summarizeRosterSlotFill(slots)).toEqual([]);
    expect(formatRosterSlotFillSummary(slots)).toBeNull();
  });
});
