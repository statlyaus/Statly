import type { Prisma } from '@prisma/client';

import { IN_ACTIVE_SEASON, inActiveSeason } from '@/server/leagues/activeSeason';

/**
 * A league's draft is the draft of its active season. Every read of "the league's draft" goes
 * through this file (tests/unit/activeSeasonDraftReaders.test.ts enforces it), so a league that has
 * moved to a new season never reads last season's draft, picks or order. A season has one draft.
 */

/** Where-filter for the draft of one league's active season. */
export function activeSeasonDraftWhere(leagueId: string) {
  return { leagueId, ...inActiveSeason(leagueId) } satisfies Prisma.DraftWhereInput;
}

/**
 * Arguments for a league's `drafts` relation inside a league read: only its active season's draft.
 * Spread the reader's own select or include over it, then take the row with activeSeasonDraftOf.
 */
export const ACTIVE_SEASON_DRAFT = {
  where: IN_ACTIVE_SEASON,
  take: 1,
} satisfies Prisma.League$draftsArgs;

/** The active season's draft from a league read with ACTIVE_SEASON_DRAFT, or null. */
export function activeSeasonDraftOf<T>(league: { drafts: readonly T[] }): T | null {
  return league.drafts[0] ?? null;
}

type DraftFinder = { draft: Pick<Prisma.TransactionClient['draft'], 'findFirst'> };

/** Reads the draft of a league's active season with the given select; null when it has none. */
export async function findActiveSeasonDraft<S extends Prisma.DraftSelect>(
  client: DraftFinder,
  leagueId: string,
  select: S
): Promise<Prisma.DraftGetPayload<{ select: S }> | null> {
  const draft = await client.draft.findFirst({ where: activeSeasonDraftWhere(leagueId), select });
  return draft as Prisma.DraftGetPayload<{ select: S }> | null;
}

/** The active season's draft of each given league, in one read. A league with no draft has no row. */
export async function findActiveSeasonDrafts<S extends Prisma.DraftSelect>(
  client: { draft: Pick<Prisma.TransactionClient['draft'], 'findMany'> },
  leagueIds: readonly string[],
  select: S
): Promise<Prisma.DraftGetPayload<{ select: S }>[]> {
  const drafts = await client.draft.findMany({
    where: { ...ACTIVE_SEASON_DRAFT.where, leagueId: { in: [...leagueIds] } },
    select,
  });
  return drafts as Prisma.DraftGetPayload<{ select: S }>[];
}
