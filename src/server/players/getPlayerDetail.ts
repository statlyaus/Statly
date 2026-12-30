import 'server-only';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { formatInjuryLabel, loadCurrentInjuries } from '@/server/injuries/injuryListReadModel';
import { resolveCanonicalPlayerId } from '@/server/players/playerIdentityService';
import { getPoolPlayer } from '@/server/players/playerPoolReadModel';
import type { Player } from '@/types/players';

/**
 * Resolves a player by canonical or legacy id and returns the Prisma pool player with their stored
 * season totals and listed injury, for the server-rendered player page. Returns null when no Prisma player matches:
 * a name in the link is never guessed, and stats are never read from Firestore here.
 */
export async function getPlayerDetail(id: string): Promise<Player | null> {
  const canonicalPlayerId = await resolveCanonicalPlayerId(decodeURIComponent(id));
  if (!canonicalPlayerId) return null;
  const [player, injury] = await Promise.all([
    getPoolPlayer(canonicalPlayerId),
    loadPlayerInjury(canonicalPlayerId),
  ]);
  return player ? { ...player, injury } : null;
}

/**
 * The player's listed injury, null when the current list does not name him, and undefined when there
 * is no current list to say: the page must not call him fit on no evidence.
 */
async function loadPlayerInjury(playerId: string): Promise<string | null | undefined> {
  try {
    const injuries = await loadCurrentInjuries({ prisma });
    if (!injuries.ok) return undefined;
    const injury = injuries.byPlayerId.get(playerId);
    return injury ? formatInjuryLabel(injury) : null;
  } catch (error) {
    logger.warn('Injury list could not be read for a player page', {
      playerId,
      error: error instanceof Error ? error.message : String(error),
    });
    return undefined;
  }
}
