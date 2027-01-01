import type { LeagueLineupAutosub } from '@prisma/client';

/**
 * A scored round's lineup as the coach left it, with its autosubs put back. An autosub covers one
 * round, so a later round carries this forward, not the scored lineup. The newest goes back first,
 * because a later scoring run can use an interchange spot an earlier autosub already used.
 */
export function lineupBeforeAutosubs<
  TPlayer extends { playerId: string; slot: string; slotIndex: number },
>(
  lineup:
    | {
        players: readonly TPlayer[];
        autosubs: readonly Pick<
          LeagueLineupAutosub,
          | 'outgoingPlayerId'
          | 'replacementPlayerId'
          | 'outgoingSlot'
          | 'outgoingSlotIndex'
          | 'interchangeSlotIndex'
          | 'resolvedAt'
        >[];
      }
    | null
    | undefined
): TPlayer[] {
  let players = [...(lineup?.players ?? [])];
  const newestFirst = [...(lineup?.autosubs ?? [])].sort(
    (left, right) => right.resolvedAt.getTime() - left.resolvedAt.getTime()
  );
  for (const autosub of newestFirst) {
    players = players.map((player) => {
      if (player.playerId === autosub.outgoingPlayerId) {
        return { ...player, slot: autosub.outgoingSlot, slotIndex: autosub.outgoingSlotIndex };
      }
      if (player.playerId === autosub.replacementPlayerId) {
        return { ...player, slot: 'INTERCHANGE', slotIndex: autosub.interchangeSlotIndex };
      }
      return player;
    });
  }
  return players;
}
