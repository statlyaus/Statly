import { describe, expect, it } from 'vitest';

import { buildRosterSlots, filterDraftPlayers } from '@/components/draft/unifiedDraftRoomHelpers';
import type { DraftPick, DraftPlayer } from '@/types/draft';

function makePick(overall: number, id: string, name: string, position: string): DraftPick {
  return {
    id: `pick-${overall}`,
    overall,
    round: 1,
    slot: overall,
    auto: false,
    madeAt: new Date('2026-03-01T00:00:00.000Z'),
    member: {
      id: 'member-1',
      userId: 'user-1',
      displayName: 'Test Coach',
      teamName: 'Test Team',
    },
    player: {
      id,
      name,
      club: 'Carlton',
      position,
      isAvailable: false,
    },
  } as DraftPick;
}

describe('filterDraftPlayers', () => {
  const players: DraftPlayer[] = [
    { id: 'p1', name: 'Nick Daicos', club: 'Collingwood', position: 'DEF/MID' } as DraftPlayer,
    { id: 'p2', name: 'Max Gawn', club: 'Melbourne', position: 'RUC' } as DraftPlayer,
    { id: 'p3', name: 'Charlie Curnow', club: 'Carlton', position: 'FWD' } as DraftPlayer,
  ];

  it('matches dual-position players for either eligible position', () => {
    expect(filterDraftPlayers(players, '', 'DEF').map((p) => p.id)).toEqual(['p1']);
    expect(filterDraftPlayers(players, '', 'MID').map((p) => p.id)).toEqual(['p1']);
    expect(filterDraftPlayers(players, '', 'RUC').map((p) => p.id)).toEqual(['p2']);
    expect(filterDraftPlayers(players, '', 'ALL').map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('buildRosterSlots', () => {
  it('places drafted players into matching position starter slots and overflows to bench', () => {
    const slots = buildRosterSlots({
      settings: {
        startingLineup: { DEF: 1, MID: 1, RUC: 1, FWD: 1 },
        benchSize: 2,
      },
      picks: [
        makePick(1, 'p-mid', 'Patrick Cripps', 'MID'),
        makePick(2, 'p-dual', 'Nick Daicos', 'DEF/MID'),
        makePick(3, 'p-mid-2', 'Marcus Bontempelli', 'MID'),
      ],
      userMemberId: 'member-1',
      userId: 'user-1',
      fallbackRosterSize: 6,
    });

    const byId = Object.fromEntries(slots.map((slot) => [slot.id, slot.player?.id ?? null]));
    // MID 1 gets Patrick Cripps; DEF 1 gets dual DEF/MID Nick Daicos; second pure MID overflows to Bench 1
    expect(byId['starter-MID-1']).toBe('p-mid');
    expect(byId['starter-DEF-1']).toBe('p-dual');
    expect(byId['starter-RUC-1']).toBeNull();
    expect(byId['starter-FWD-1']).toBeNull();
    expect(byId['bench-1']).toBe('p-mid-2');
    expect(byId['bench-2']).toBeNull();
  });
});
