import { randomInt } from 'node:crypto';

import type { PickOrder } from '@prisma/client';

/** The one server shuffle for a draft order: every order of the teams is equally likely. */
export function shuffleDrafters<T>(drafters: readonly T[]): T[] {
  const shuffled = [...drafters];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j] as T, shuffled[i] as T];
  }
  return shuffled;
}

/**
 * Adds teams to an order that exists. A random order takes each one at an evenly random place, which
 * keeps the whole order random without moving anyone else about; a manual order takes them last.
 */
export function placeNewDrafters<T>(
  order: readonly T[],
  added: readonly T[],
  pickOrder: PickOrder
): T[] {
  const placed = [...order];
  for (const drafter of added) {
    placed.splice(
      pickOrder === 'RANDOM' ? randomInt(placed.length + 1) : placed.length,
      0,
      drafter
    );
  }
  return placed;
}
