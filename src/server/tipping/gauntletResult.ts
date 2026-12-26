/**
 * The Gauntlet's result, which is final once it is stored. Nothing names a winner until then: the
 * hourly results check (`/api/cron/afl-results`) stores it, and so does deleting an account that
 * played, before its picks go. After that the pages play the season again from the fixture and
 * results stored with it, and take the winners from the stored rows. The rules are written in
 * docs/domain/tipping.md.
 */
import type { Prisma, PrismaClient } from '@prisma/client';
import { z } from 'zod';

import { prisma } from '@/lib/prisma';

import { loadSeasonFixture, loadSeasonResults } from './fixture';
import {
  announcedPool,
  gauntletSeason,
  playGauntlet,
  type GauntletPool,
  type GauntletSeason,
  type StoredGauntletPick,
} from './gauntletRules';
import { lockAccountRow, type AccountRow } from '@/server/account/accountRow';

export type GauntletPoolClient = Pick<
  PrismaClient,
  'aflMatch' | 'aflMatchResult' | 'tippingGauntletPick' | 'tippingGauntletResult'
>;

export interface GauntletState {
  readonly season: GauntletSeason;
  readonly pool: GauntletPool;
  /** The result is stored, so the winners can be named. `pool.decided` alone does not mean that. */
  readonly announced: boolean;
  readonly picksByUser: ReadonlyMap<string, readonly StoredGauntletPick[]>;
}

const leftAfterRows = z.array(z.object({ round: z.number(), left: z.number() })).min(1);
const fixtureRows = z.array(
  z.object({
    matchUid: z.string(),
    season: z.number(),
    round: z.number(),
    homeTeam: z.string(),
    awayTeam: z.string(),
    startTimeUtc: z.coerce.date(),
    status: z.enum(['scheduled', 'in_progress', 'final']),
    lastUpdatedAt: z.coerce.date(),
    venue: z.string(),
  })
);
const resultRows = z.array(
  z.object({
    matchUid: z.string(),
    homeClub: z.string(),
    awayClub: z.string(),
    homePoints: z.number().nullable(),
    awayPoints: z.number().nullable(),
    status: z.enum(['FINAL', 'ABANDONED']),
  })
);

async function loadPicks(year: number, client: Pick<PrismaClient, 'tippingGauntletPick'>) {
  const rows = await client.tippingGauntletPick.findMany({
    where: { season: year },
    select: { userId: true, round: true, matchUid: true, pickedClub: true },
  });
  const picksByUser = new Map<string, StoredGauntletPick[]>();
  for (const { userId, ...pick } of rows) {
    picksByUser.set(userId, [...(picksByUser.get(userId) ?? []), pick]);
  }
  return {
    picksByUser,
    entries: [...picksByUser].map(([userId, picks]) => ({ userId, picks })),
  };
}

/** The season as it stands on the current fixture and results, whether or not it is announced. */
async function playSeason(
  year: number,
  now: Date,
  client: GauntletPoolClient,
  playedThrough?: number
) {
  const [fixture, results, { picksByUser, entries }] = await Promise.all([
    loadSeasonFixture(year, client),
    loadSeasonResults(year, client),
    loadPicks(year, client),
  ]);
  const season = gauntletSeason(fixture, results, now);
  return {
    fixture,
    results,
    season,
    pool: playGauntlet(season, entries, playedThrough),
    picksByUser,
  };
}

/** The season's Gauntlet: its announced result, or how it stands now. Reads only. */
export async function loadGauntletState(
  year: number,
  now: Date,
  client: GauntletPoolClient
): Promise<GauntletState> {
  const stored = await client.tippingGauntletResult.findUnique({
    where: { season: year },
    include: { winners: { orderBy: { id: 'asc' } } },
  });
  if (!stored) {
    const { season, pool, picksByUser } = await playSeason(year, now, client);
    return { season, pool, picksByUser, announced: false };
  }
  const { picksByUser, entries } = await loadPicks(year, client);
  const season = gauntletSeason(
    fixtureRows.parse(stored.fixture),
    resultRows.parse(stored.results),
    stored.announcedAt
  );
  const pool = announcedPool(season, entries, {
    entrants: stored.entrants,
    leftAfter: leftAfterRows.parse(stored.leftAfter),
    winners: stored.winners,
  });
  return { season, pool, picksByUser, announced: true };
}

/**
 * Held until the transaction ends. Announcing and deleting an account hold it alone, so they never
 * overlap; saving a pick shares it, so saves do not queue for each other but none lands around an
 * announcement or a deletion. Every transaction locks in this order: comps by id, this, then the
 * player's User row.
 */
async function lockResults(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('tipping-gauntlet-result'))`;
}

/** The locks for saving a pick, and the account as it is once they are held. */
export async function lockForGauntletPick(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<AccountRow | null> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(hashtext('tipping-gauntlet-result'))`;
  return lockAccountRow(tx, userId);
}

const toJson = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;

/**
 * Stores the season's result if it is decided and not stored yet, and returns whether it did, with
 * the last round that is over. The caller holds the lock.
 */
async function announce(
  tx: Prisma.TransactionClient,
  year: number,
  announcedAt: Date,
  playedThrough?: number
): Promise<{ isNew: boolean; lastRound?: number }> {
  const stored = await tx.tippingGauntletResult.findUnique({
    where: { season: year },
    select: { season: true },
  });
  if (stored) return { isNew: false };
  const { fixture, results, pool } = await playSeason(year, announcedAt, tx, playedThrough);
  const lastRound = pool.leftAfter.at(-1)?.round;
  if (!pool.decided) return { isNew: false, lastRound };
  const { winnerIds } = pool.decided;
  await tx.tippingGauntletResult.create({
    data: {
      season: year,
      entrants: pool.entrants,
      leftAfter: toJson(pool.leftAfter),
      fixture: toJson(fixture),
      results: toJson(results),
      announcedAt,
      winners: {
        create: pool.players
          .filter((player) => winnerIds.includes(player.userId))
          .map(({ userId, margin, roundsSurvived }) => ({ userId, margin, roundsSurvived })),
      },
    },
  });
  return { isNew: true, lastRound };
}

async function playedSeasons(
  client: Pick<PrismaClient, 'tippingGauntletPick'>,
  userId?: string
): Promise<number[]> {
  const rows = await client.tippingGauntletPick.groupBy({
    by: ['season'],
    where: { userId },
    orderBy: { season: 'asc' },
  });
  return rows.map((row) => row.season);
}

/**
 * Announces every Gauntlet that has been decided and is not stored yet. Running it again, or twice at
 * once, stores nothing more. A season that fails is returned with its error and holds up no other.
 */
export async function announceGauntletResults(
  now?: Date,
  client: Pick<PrismaClient, '$transaction' | 'tippingGauntletPick'> = prisma
): Promise<{ announced: number[]; failed: { season: number; error: unknown }[] }> {
  const announced: number[] = [];
  const failed: { season: number; error: unknown }[] = [];
  for (const season of await playedSeasons(client)) {
    try {
      const { isNew } = await client.$transaction(async (tx) => {
        await lockResults(tx);
        return announce(tx, season, now ?? new Date());
      });
      if (isNew) announced.push(season);
    } catch (error) {
      failed.push({ season, error });
    }
  }
  return { announced, failed };
}

/**
 * Takes a deleted account out of the Gauntlet. A result its picks have already decided is announced
 * first, so the win is not passed to someone else; a win keeps its row without the account. A result
 * that its going decides is announced too, while the rounds played with it in are still known.
 */
export async function removeGauntletPlayer(
  tx: Prisma.TransactionClient,
  userId: string
): Promise<void> {
  await lockResults(tx);
  await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${userId} FOR UPDATE`;
  const now = new Date();
  const playedThrough = new Map<number, number | undefined>();
  for (const season of await playedSeasons(tx, userId)) {
    playedThrough.set(season, (await announce(tx, season, now)).lastRound);
  }
  await tx.tippingGauntletWinner.updateMany({ where: { userId }, data: { userId: null } });
  await tx.tippingGauntletPick.deleteMany({ where: { userId } });
  for (const [season, lastRound] of playedThrough) await announce(tx, season, now, lastRound);
}
