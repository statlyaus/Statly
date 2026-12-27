import { randomUUID } from 'node:crypto';

import type { LeagueTradeOutboxEvent, SocialOutboxEvent } from '@prisma/client';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { OUTBOX_MAX_ATTEMPTS } from '@/server/outbox/outboxRetention';

const STALE_LOCK_MS = 60_000;

type OutboxRowByTable = {
  socialOutboxEvent: SocialOutboxEvent;
  leagueTradeOutboxEvent: LeagueTradeOutboxEvent;
};

export type OutboxTableName = keyof OutboxRowByTable;

type ClaimableWhere = {
  attempts: { lt: number };
  OR: [
    { status: { in: Array<'PENDING' | 'FAILED'> }; availableAt: { lte: Date } },
    { status: 'PROCESSING'; lockedAt: { lte: Date } },
  ];
};

function getClaimedArgs(claimToken: string) {
  return {
    where: { lockedBy: claimToken, status: 'PROCESSING' as const },
    orderBy: { sequence: 'asc' as const },
  };
}

function getClaimArgs(where: ClaimableWhere, sequences: number[], now: Date, claimToken: string) {
  return {
    where: { ...where, sequence: { in: sequences } },
    data: {
      status: 'PROCESSING' as const,
      lockedAt: now,
      lockedBy: claimToken,
      attempts: { increment: 1 },
    },
  };
}

function getFailedArgs(sequence: number, availableAt: Date, lastError: string) {
  return {
    where: { sequence },
    data: {
      status: 'FAILED' as const,
      availableAt,
      lockedAt: null,
      lockedBy: null,
      lastError,
    },
  };
}

function getPublishedArgs(sequences: number[], claimToken: string, publishedAt: Date) {
  return {
    where: { sequence: { in: sequences }, lockedBy: claimToken, status: 'PROCESSING' as const },
    data: {
      status: 'PUBLISHED' as const,
      publishedAt,
      lockedAt: null,
      lockedBy: null,
      lastError: null,
    },
  };
}

function makeTableOps<K extends OutboxTableName>(table: K) {
  if (table === 'socialOutboxEvent') {
    const model = prisma.socialOutboxEvent;
    return {
      findCandidates: (where: ClaimableWhere, take: number) =>
        model.findMany({ where, orderBy: [{ sequence: 'asc' }], take, select: { sequence: true } }),
      claim: (where: ClaimableWhere, sequences: number[], now: Date, claimToken: string) =>
        model.updateMany(getClaimArgs(where, sequences, now, claimToken)),
      loadClaimed: (claimToken: string) =>
        model.findMany(getClaimedArgs(claimToken)) as Promise<OutboxRowByTable[K][]>,
      markFailed: (sequence: number, availableAt: Date, lastError: string) =>
        model.update(getFailedArgs(sequence, availableAt, lastError)),
      markPublished: (sequences: number[], claimToken: string, publishedAt: Date) =>
        model.updateMany(getPublishedArgs(sequences, claimToken, publishedAt)),
    };
  }

  const model = prisma.leagueTradeOutboxEvent;
  return {
    findCandidates: (where: ClaimableWhere, take: number) =>
      model.findMany({ where, orderBy: [{ sequence: 'asc' }], take, select: { sequence: true } }),
    claim: (where: ClaimableWhere, sequences: number[], now: Date, claimToken: string) =>
      model.updateMany(getClaimArgs(where, sequences, now, claimToken)),
    loadClaimed: (claimToken: string) =>
      model.findMany(getClaimedArgs(claimToken)) as Promise<OutboxRowByTable[K][]>,
    markFailed: (sequence: number, availableAt: Date, lastError: string) =>
      model.update(getFailedArgs(sequence, availableAt, lastError)),
    markPublished: (sequences: number[], claimToken: string, publishedAt: Date) =>
      model.updateMany(getPublishedArgs(sequences, claimToken, publishedAt)),
  };
}

/**
 * Claims due or stale-locked outbox rows, delivers each via `publish`, retries failures with
 * exponential backoff, and marks all delivered rows `PUBLISHED` in a single batch update.
 */
export async function flushOutboxBatch<K extends OutboxTableName>(options: {
  table: K;
  batchSize?: number;
  failureMessage: string;
  publish: (row: OutboxRowByTable[K]) => Promise<void>;
}): Promise<number> {
  const { table, batchSize = 50, failureMessage, publish } = options;
  const ops = makeTableOps(table);
  const now = new Date();
  const staleLockBefore = new Date(now.getTime() - STALE_LOCK_MS);
  const claimable: ClaimableWhere = {
    attempts: { lt: OUTBOX_MAX_ATTEMPTS },
    OR: [
      { status: { in: ['PENDING', 'FAILED'] }, availableAt: { lte: now } },
      { status: 'PROCESSING', lockedAt: { lte: staleLockBefore } },
    ],
  };

  const candidates = await ops.findCandidates(claimable, Math.max(1, Math.min(batchSize, 200)));
  if (candidates.length === 0) return 0;

  const claimToken = `${process.pid}:${randomUUID()}`;
  await ops.claim(
    claimable,
    candidates.map((candidate) => candidate.sequence),
    now,
    claimToken
  );

  const claimed = await ops.loadClaimed(claimToken);

  const publishedSequences: number[] = [];
  for (const event of claimed) {
    try {
      await publish(event);
      publishedSequences.push(event.sequence);
    } catch (error) {
      const retryDelayMs = Math.min(60_000, 1_000 * 2 ** Math.max(0, event.attempts));
      await ops.markFailed(
        event.sequence,
        new Date(Date.now() + retryDelayMs),
        error instanceof Error ? error.message.slice(0, 2_000) : String(error)
      );
      logger.warn(failureMessage, {
        eventId: event.id,
        sequence: event.sequence,
        leagueId: event.leagueId,
        attempts: event.attempts,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  if (publishedSequences.length > 0) {
    await ops.markPublished(publishedSequences, claimToken, new Date());
  }

  return publishedSequences.length;
}
