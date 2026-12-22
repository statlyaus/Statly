import {
  DraftDirection,
  DraftStatus,
  DraftType,
  LeagueRole,
  PickOrder,
  WaiverRule,
} from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import { draftRepository } from '@/server/draft/repository/DraftRepository';
import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { RosterProjectionService } from '@/server/rosters/RosterProjectionService';
import { activateLeagueSeason } from './helpers/leagueSeason';

// The pick total is fixed when the draft starts, but the catalogue sync can retire players while it
// runs. Two teams, four picks planned, two made; then the last two players leave the pool. The
// expired pick has nobody to take, so the draft ends with the picks it has.
const FIXTURE = {
  leagueId: 'integration-pool-exhausted-league',
  draftId: 'integration-pool-exhausted-draft',
  settingsId: 'integration-pool-exhausted-settings',
} as const;
const userIds = ['integration-pool-exhausted-user-1', 'integration-pool-exhausted-user-2'];
const memberIds = ['integration-pool-exhausted-member-1', 'integration-pool-exhausted-member-2'];
const playerIds = [
  'integration-pool-exhausted-player-1',
  'integration-pool-exhausted-player-2',
  'integration-pool-exhausted-player-3',
  'integration-pool-exhausted-player-4',
];
const SCHEDULING_VERSION = 2;

// The pool is every active player in the database, so other files' leftovers are parked for the
// test and restored after it.
let parkedPlayerIds: string[] = [];

async function removeFixture(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.leagueRosterPlayer.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.waiverPriority.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.draftEvent.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.pick.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.draftOrder.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.draft.deleteMany({ where: { id: FIXTURE.draftId } });
    await tx.leagueMember.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.league.deleteMany({ where: { id: FIXTURE.leagueId } });
    await tx.leagueSettings.deleteMany({ where: { id: FIXTURE.settingsId } });
    await tx.user.deleteMany({ where: { id: { in: userIds } } });
    await tx.player.deleteMany({ where: { id: { in: playerIds } } });
  });
}

async function seedFixture(): Promise<void> {
  const startedAt = new Date(Date.now() - 120_000);
  await prisma.$transaction(async (tx) => {
    await tx.user.createMany({
      data: userIds.map((id, index) => ({
        id,
        email: `integration-pool-exhausted-${index + 1}@statly.local`,
        passwordHash: 'integration-only',
        displayName: `Integration Pool ${index + 1}`,
        timeZone: 'Australia/Melbourne',
      })),
    });
    await tx.player.createMany({
      data: playerIds.map((id, index) => ({
        id,
        name: `Integration Pool Player ${index + 1}`,
        club: 'Integration FC',
        position: 'MID',
        active: true,
      })),
    });
    await tx.leagueSettings.create({
      data: {
        id: FIXTURE.settingsId,
        rosterSize: 2,
        benchSize: 0,
        maxTeams: 2,
        pickSeconds: 60,
        positionLimitsJson: { DEF: 0, MID: 2, RUC: 0, FWD: 0, BENCH: 0 },
        draftType: DraftType.SNAKE,
        pickOrder: PickOrder.MANUAL,
        waiverRule: WaiverRule.ROLLING,
        startAt: startedAt,
        timeZone: 'Australia/Melbourne',
        locked: true,
      },
    });
    await tx.league.create({
      data: {
        id: FIXTURE.leagueId,
        name: 'Integration Pool Exhausted League',
        inviteCode: 'INTPOOL1',
        ownerId: userIds[0],
        settingsId: FIXTURE.settingsId,
        categoriesJson: [],
        createdAt: startedAt,
      },
    });
    await activateLeagueSeason(tx, FIXTURE.leagueId);
    await tx.leagueMember.createMany({
      data: memberIds.map((id, index) => ({
        id,
        leagueId: FIXTURE.leagueId,
        userId: userIds[index],
        role: index === 0 ? LeagueRole.OWNER : LeagueRole.MANAGER,
        teamName: `Integration Pool Team ${index + 1}`,
        draftSlot: index + 1,
        joinedAt: startedAt,
      })),
    });
    // Round one is done; the round-two pick (slot 2 in a snake) ran out of time a minute ago.
    await tx.draft.create({
      data: {
        id: FIXTURE.draftId,
        leagueId: FIXTURE.leagueId,
        seasonId: await activateLeagueSeason(tx, FIXTURE.leagueId),
        status: DraftStatus.LIVE,
        currentPick: 3,
        totalPicks: 4,
        round: 2,
        direction: DraftDirection.REVERSE,
        lobbyStatus: 'LIVE',
        lobbyOpenAt: startedAt,
        startedAt,
        pickStartedAt: new Date(Date.now() - 61_000),
        pickDeadlineAt: new Date(Date.now() - 1_000),
        clockDurationSeconds: 60,
        schedulingVersion: SCHEDULING_VERSION,
      },
    });
    await tx.draftOrder.createMany({
      data: memberIds.map((memberId, index) => ({
        draftId: FIXTURE.draftId,
        memberId,
        slot: index + 1,
      })),
    });
    await tx.pick.createMany({
      data: memberIds.map((memberId, index) => ({
        draftId: FIXTURE.draftId,
        overall: index + 1,
        round: 1,
        slot: index + 1,
        memberId,
        playerId: playerIds[index],
        auto: false,
      })),
    });
  });
}

async function isOnExpirySchedule(): Promise<boolean> {
  const schedules = await draftRepository.read((client) =>
    draftRepository.listLiveDraftPickExpirySchedules(client)
  );
  return schedules.some((schedule) => schedule.draftId === FIXTURE.draftId);
}

describe('auto-pick when the player pool runs out', () => {
  beforeAll(async () => {
    await removeFixture();
    await seedFixture();
    const others = await prisma.player.findMany({
      where: { active: true, id: { notIn: playerIds } },
      select: { id: true },
    });
    parkedPlayerIds = others.map((player) => player.id);
    await prisma.player.updateMany({
      where: { id: { in: parkedPlayerIds } },
      data: { active: false },
    });
  });

  afterAll(async () => {
    await prisma.player.updateMany({
      where: { id: { in: parkedPlayerIds } },
      data: { active: true },
    });
    await removeFixture();
  });

  it('completes the draft with the picks made instead of failing every expiry', async () => {
    // The catalogue sync retires the two players nobody has drafted.
    await prisma.player.updateMany({
      where: { id: { in: playerIds.slice(2) } },
      data: { active: false },
    });
    expect(await isOnExpirySchedule()).toBe(true);

    const service = new DraftApplicationService(new RosterProjectionService(prisma));
    const result = await service.autoPick({
      draftId: FIXTURE.draftId,
      expectedSchedulingVersion: SCHEDULING_VERSION,
      requireExpired: true,
    });

    expect(result.isComplete).toBe(true);
    expect(result.events).toEqual(['draft:completed']);
    expect(result.publishState).toBe(true);
    expect(result.data.pick).toBeUndefined();

    const [draft, roster, waiverPriorities, events] = await Promise.all([
      prisma.draft.findUniqueOrThrow({ where: { id: FIXTURE.draftId } }),
      prisma.leagueRosterPlayer.findMany({
        where: { leagueId: FIXTURE.leagueId },
        orderBy: { memberId: 'asc' },
        select: { memberId: true, playerId: true, acquiredBy: true },
      }),
      prisma.waiverPriority.findMany({ where: { leagueId: FIXTURE.leagueId } }),
      prisma.draftEvent.findMany({ where: { draftId: FIXTURE.draftId } }),
    ]);

    expect(draft).toMatchObject({
      status: DraftStatus.COMPLETED,
      currentPick: 3,
      totalPicks: 2,
      pickDeadlineAt: null,
      schedulingVersion: SCHEDULING_VERSION + 1,
    });
    expect(draft.completedAt).toBeInstanceOf(Date);
    expect(roster).toEqual([
      { memberId: memberIds[0], playerId: playerIds[0], acquiredBy: 'DRAFT' },
      { memberId: memberIds[1], playerId: playerIds[1], acquiredBy: 'DRAFT' },
    ]);
    expect(waiverPriorities).toHaveLength(2);
    expect(events).toHaveLength(1);
    expect(events[0].event).toBe('draft:completed');
    expect(events[0].payload).toMatchObject({
      status: DraftStatus.COMPLETED,
      reason: 'PLAYER_POOL_EXHAUSTED',
      currentPick: 3,
      plannedTotalPicks: 4,
      schedulingVersion: SCHEDULING_VERSION + 1,
    });

    // The reconciler stops re-arming the expiry, and a late expiry job reads a finished draft.
    expect(await isOnExpirySchedule()).toBe(false);
    await expect(
      service.autoPick({
        draftId: FIXTURE.draftId,
        expectedSchedulingVersion: SCHEDULING_VERSION + 1,
        requireExpired: true,
      })
    ).rejects.toThrow('bad_request:Draft is not active');
  });
});
