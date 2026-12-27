interface Placement {
  playerId: string;
  slot: string;
  slotIndex: number;
}

/** The lineup a coach was changing, as they last saw it saved. Null when the request does not say. */
export function readLineupBase(value: unknown): Placement[] | null {
  if (!Array.isArray(value)) return null;
  return value.filter(
    (entry): entry is Placement =>
      Boolean(entry) &&
      typeof entry === 'object' &&
      typeof entry.playerId === 'string' &&
      typeof entry.slot === 'string' &&
      typeof entry.slotIndex === 'number'
  );
}

/**
 * Whether the saved lineup has moved on since the coach opened it, on another device or in another
 * tab. Only players who can still move count: one who has locked or left the squad has their own
 * rules, and telling the coach about them here would be the wrong message.
 */
export function lineupMovedOn(
  base: readonly Placement[],
  saved: readonly Placement[],
  canMove: (playerId: string) => boolean
): boolean {
  const key = (players: readonly Placement[]) =>
    players
      .filter((player) => canMove(player.playerId))
      .map((player) => `${player.playerId}:${player.slot}:${player.slotIndex}`)
      .sort()
      .join('|');
  return key(base) !== key(saved);
}
