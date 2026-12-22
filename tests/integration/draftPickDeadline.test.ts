import {
  DraftDirection,
  DraftStatus,
  DraftType,
  LeagueRole,
  PickOrder,
  WaiverRule,
} from '@prisma/client';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { PickWindowClosedError } from '@/server/draft/domain/pickWindowClosed';
import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { RosterProjectionService } from '@/server/rosters/RosterProjectionService';
import { activateLeagueSeason } from './helpers/leagueSeason';

// Who wins an expired pick is decided by the database clock, not by the clock of whichever process
// (web app or draft worker) runs the command. Two teams, member 1 on the clock at pick 1, with one
// player queued. The process clock is moved an hour either way to show it no longer decides.
const FIXTURE = {
  leagueId: 'integration-pick-deadline-league',
  draftId: 'integration-pick-deadline-draft',
  settingsId: 'integration-pick-deadline-settings',
} as const;
const userIds = ['integration-pick-deadline-user-1', 'integration-pick-deadline-user-2'];
const memberIds = ['integration-pick-deadline-member-1', 'integration-pick-deadline-member-2'];
const playerIds = [
  'integration-pick-deadline-player-1',
  'integration-pick-deadline-player-2',
  'integration-pick-deadline-player-3',
  'integration-pick-deadline-player-4',
];
const QUEUED_PLAYER_ID = playerIds[3];
const CHOSEN_PLAYER_ID = playerIds[0];
const SCHEDULING_VERSION = 4;
const HOUR_MS = 60 * 60 * 1000;

async function removeFixture(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.draftEvent.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.preDraftQueue.deleteMany({ where: { draftId: FIXTURE.draftId } });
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

/** Seeds a live draft whose current pick deadline is `deadlineOffsetMs` from now (real time). */
async function seedFixture(deadlineOffsetMs: number): Promise<void> {
  const now = Date.now();
  const startedAt = new Date(now - 120_000);
  await prisma.$transaction(async (tx) => {
    await tx.user.createMany({
      data: userIds.map((id, index) => ({
        id,
        email: `integration-pick-deadline-${index + 1}@statly.local`,
        passwordHash: 'integration-only',
        displayName: `Integration Deadline ${index + 1}`,
        timeZone: 'Australia/Melbourne',
      })),
    });
    await tx.player.createMany({
      data: playerIds.map((id, index) => ({
        id,
        name: `Integration Deadline Player ${index + 1}`,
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
        name: 'Integration Pick Deadline League',
        inviteCode: 'INTDEAD1',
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
        teamName: `Integration Deadline Team ${index + 1}`,
        draftSlot: index + 1,
        joinedAt: startedAt,
      })),
    });
    await tx.draft.create({
      data: {
        id: FIXTURE.draftId,
        leagueId: FIXTURE.leagueId,
        seasonId: await activateLeagueSeason(tx, FIXTURE.leagueId),
        status: DraftStatus.LIVE,
        currentPick: 1,
        totalPicks: 4,
        round: 1,
        direction: DraftDirection.FORWARD,
        lobbyStatus: 'LIVE',
        lobbyOpenAt: startedAt,
        startedAt,
        pickStartedAt: new Date(now + deadlineOffsetMs - 60_000),
        pickDeadlineAt: new Date(now + deadlineOffsetMs),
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
    await tx.preDraftQueue.create({
      data: {
        draftId: FIXTURE.draftId,
        memberId: memberIds[0],
        playerId: QUEUED_PLAYER_ID,
        rank: 1,
      },
    });
  });
}

/** Moves only `Date` in this process; PostgreSQL keeps the real time. */
function shiftProcessClock(offsetMs: number): void {
  vi.useFakeTimers({ now: Date.now() + offsetMs, toFake: ['Date'] });
}

async function firstPick() {
  return prisma.pick.findUnique({
    where: { draftId_overall: { draftId: FIXTURE.draftId, overall: 1 } },
    select: { memberId: true, playerId: true, auto: true },
  });
}

function service(): DraftApplicationService {
  return new DraftApplicationService(new RosterProjectionService(prisma));
}

describe('pick deadlines are judged by the database clock', () => {
  beforeEach(async () => {
    await removeFixture();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  afterAll(async () => {
    await removeFixture();
  });

  it('turns a manual pick after the deadline into the auto-pick, even when the process clock is behind', async () => {
    await seedFixture(-5_000);
    shiftProcessClock(-HOUR_MS);

    const attempt = service().makePick({
      draftId: FIXTURE.draftId,
      actorUserId: userIds[0],
      playerId: CHOSEN_PLAYER_ID,
      expectedOverall: 1,
    });

    const error = await attempt.catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(PickWindowClosedError);
    expect((error as Error).message).toBe(
      'conflict:Your pick window closed and the pick was made for you.'
    );
    // The error carries the auto-pick that committed, so the route can publish it.
    expect((error as PickWindowClosedError).autoPick.data.pick?.player.id).toBe(QUEUED_PLAYER_ID);
    expect((error as PickWindowClosedError).autoPick.events).toEqual(['draft:auto-pick']);

    expect(await firstPick()).toEqual({
      memberId: memberIds[0],
      playerId: QUEUED_PLAYER_ID,
      auto: true,
    });
    const draft = await prisma.draft.findUniqueOrThrow({ where: { id: FIXTURE.draftId } });
    expect(draft).toMatchObject({ currentPick: 2, schedulingVersion: SCHEDULING_VERSION + 1 });
  });

  it('keeps a manual pick made before the deadline, even when the process clock is ahead', async () => {
    await seedFixture(5 * 60_000);
    shiftProcessClock(HOUR_MS);

    const result = await service().makePick({
      draftId: FIXTURE.draftId,
      actorUserId: userIds[0],
      playerId: CHOSEN_PLAYER_ID,
      expectedOverall: 1,
    });

    expect(result.data.pick?.player.id).toBe(CHOSEN_PLAYER_ID);
    expect(await firstPick()).toEqual({
      memberId: memberIds[0],
      playerId: CHOSEN_PLAYER_ID,
      auto: false,
    });
  });

  it('refuses an expiry auto-pick before the database deadline, even when the process clock is past it', async () => {
    await seedFixture(5 * 60_000);
    shiftProcessClock(HOUR_MS);

    await expect(
      service().autoPick({
        draftId: FIXTURE.draftId,
        expectedSchedulingVersion: SCHEDULING_VERSION,
        requireExpired: true,
      })
    ).rejects.toThrow('conflict:Pick clock has not expired');
    expect(await firstPick()).toBeNull();
  });

  it('makes an expiry auto-pick after the database deadline, even when the process clock is behind', async () => {
    await seedFixture(-5_000);
    shiftProcessClock(-HOUR_MS);

    const result = await service().autoPick({
      draftId: FIXTURE.draftId,
      expectedSchedulingVersion: SCHEDULING_VERSION,
      requireExpired: true,
    });

    expect(result.data.pick?.player.id).toBe(QUEUED_PLAYER_ID);
    expect(await firstPick()).toMatchObject({ playerId: QUEUED_PLAYER_ID, auto: true });
  });
});
