import { describe, expect, it } from 'vitest';

import { buildRosterSlots, filterDraftPlayers } from '@/components/draft/unifiedDraftRoomHelpers';
import type { DraftPlayer } from '@/types/draft';

function makePlayer(id: string, position: string): DraftPlayer {
  return { id, name: id, club: 'Carlton', position, isAvailable: false };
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
  const positionLimits = { DEF: 1, MID: 1, RUC: 1, FWD: 1, BENCH: 1 };
  const slotHolders = (players: DraftPlayer[]) =>
    buildRosterSlots({ positionLimits, players, fallbackRosterSize: 5 }).map((slot) => [
      slot.id,
      slot.label,
      slot.player?.id ?? null,
    ]);

  it('fills each position, then the bench', () => {
    expect(
      slotHolders([
        makePlayer('mid', 'MID'),
        makePlayer('dual', 'DEF/MID'),
        makePlayer('mid-2', 'MID'),
      ])
    ).toEqual([
      ['starter-DEF-1', 'DEF 1', 'dual'],
      ['starter-MID-1', 'MID 1', 'mid'],
      ['starter-RUC-1', 'RUC 1', null],
      ['starter-FWD-1', 'FWD 1', null],
      ['bench-1', 'Bench 1', 'mid-2'],
    ]);
  });

  it('moves a dual-position player over so a later pick can start', () => {
    const holders = slotHolders([makePlayer('dual', 'DEF/MID'), makePlayer('def', 'DEF')]);

    expect(holders[0]).toEqual(['starter-DEF-1', 'DEF 1', 'def']);
    expect(holders[1]).toEqual(['starter-MID-1', 'MID 1', 'dual']);
    expect(holders[4]).toEqual(['bench-1', 'Bench 1', null]);
  });

  it('adds a slot for a player the limits have no room for', () => {
    const holders = slotHolders([
      makePlayer('ruc', 'RUC'),
      makePlayer('ruc-2', 'RUC'),
      makePlayer('ruc-3', 'RUC'),
    ]);

    expect(holders.slice(4)).toEqual([
      ['bench-1', 'Bench 1', 'ruc-2'],
      ['roster-6', 'Roster 6', 'ruc-3'],
    ]);
  });
});
