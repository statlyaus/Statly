import { DraftDirection, DraftStatus, DraftType } from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import { draftRepository } from '@/server/draft/repository/DraftRepository';
import { activateLeagueSeason } from './helpers/leagueSeason';

const OWNER_ID = 'integration-outbox-fencing-owner';
const DRAFT = 'integration-outbox-fencing-draft';

async function removeFixture(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.draft.deleteMany({ where: { id: DRAFT } });
    await tx.league.deleteMany({ where: { id: DRAFT } });
    await tx.leagueSettings.deleteMany({ where: { id: DRAFT } });
    await tx.user.deleteMany({ where: { id: OWNER_ID } });
  });
}

async function seedDraft(): Promise<void> {
  await prisma.user.create({
    data: {
      id: OWNER_ID,
      email: 'integration-outbox-fencing@example.test',
      passwordHash: 'test',
      displayName: 'Outbox Fencing Owner',
    },
  });
  await prisma.leagueSettings.create({
    data: {
      id: DRAFT,
      rosterSize: 22,
      benchSize: 0,
      maxTeams: 12,
      pickSeconds: 120,
      draftType: DraftType.SNAKE,
    },
  });
  await prisma.league.create({
    data: { id: DRAFT, name: DRAFT, inviteCode: 'INTFEN01', ownerId: OWNER_ID, settingsId: DRAFT },
  });
  await prisma.draft.create({
    data: {
      id: DRAFT,
      leagueId: DRAFT,
      seasonId: await activateLeagueSeason(prisma, DRAFT),
      status: DraftStatus.SCHEDULED,
      currentPick: 1,
      totalPicks: 264,
      round: 1,
      direction: DraftDirection.FORWARD,
    },
  });
}

// One pending event, claimed by the flush that took it over after the first claim expired.
async function eventClaimedBy(lockerId: string): Promise<string> {
  const event = await prisma.draftEvent.create({
    data: {
      draftId: DRAFT,
      leagueId: DRAFT,
      event: 'draft:paused',
      sequence: 1,
      lockedAt: new Date(),
      lockedBy: lockerId,
    },
  });
  return event.id;
}

describe('draft outbox claim fencing', () => {
  beforeEach(async () => {
    await removeFixture();
    await seedDraft();
  });

  afterAll(removeFixture);

  it('lets only the current holder mark its rows published', async () => {
    const eventId = await eventClaimedBy('flush-new');

    const staleUpdated = await prisma.$transaction((tx) =>
      draftRepository.markDraftEventsPublished(tx, { eventIds: [eventId], lockerId: 'flush-old' })
    );
    const afterStale = await prisma.draftEvent.findUniqueOrThrow({ where: { id: eventId } });

    expect(staleUpdated).toBe(0);
    expect(afterStale).toMatchObject({ publishedAt: null, lockedBy: 'flush-new', attempts: 0 });

    const ownerUpdated = await prisma.$transaction((tx) =>
      draftRepository.markDraftEventsPublished(tx, { eventIds: [eventId], lockerId: 'flush-new' })
    );
    const afterOwner = await prisma.draftEvent.findUniqueOrThrow({ where: { id: eventId } });

    expect(ownerUpdated).toBe(1);
    expect(afterOwner.publishedAt).not.toBeNull();
    expect(afterOwner.lockedBy).toBeNull();
  });

  it('lets only the current holder mark its rows failed', async () => {
    const eventId = await eventClaimedBy('flush-new');

    const staleUpdated = await prisma.$transaction((tx) =>
      draftRepository.markDraftEventsFailed(tx, {
        eventIds: [eventId],
        lockerId: 'flush-old',
        errorMessage: 'redis timed out',
      })
    );
    const afterStale = await prisma.draftEvent.findUniqueOrThrow({ where: { id: eventId } });

    expect(staleUpdated).toBe(0);
    expect(afterStale).toMatchObject({ lockedBy: 'flush-new', attempts: 0, lastError: null });
  });

  it('returns a backlogged draft in sequence order even when an earlier event failed', async () => {
    // Event 1 failed twice; events 2 and 3 were written after it and have never been tried.
    await prisma.draftEvent.createMany({
      data: [1, 2, 3].map((sequence) => ({
        draftId: DRAFT,
        leagueId: DRAFT,
        event: 'draft:paused',
        sequence,
        attempts: sequence === 1 ? 2 : 0,
        lastError: sequence === 1 ? 'redis down' : null,
        createdAt: new Date(`2026-06-09T10:00:0${sequence}.000Z`),
      })),
    });
    // Other files share this database; leave room for any pending events they left behind.
    const others = await prisma.draftEvent.count({
      where: { publishedAt: null, draftId: { not: DRAFT } },
    });

    const batch = await prisma.$transaction((tx) =>
      draftRepository.listPendingDraftEventsBatch(tx, others + 2)
    );
    const ours = batch.filter((event) => event.draftId === DRAFT).map((event) => event.sequence);

    expect(ours.length).toBeGreaterThanOrEqual(2);
    expect(ours).toEqual([1, 2, 3].slice(0, ours.length));
  });
});
