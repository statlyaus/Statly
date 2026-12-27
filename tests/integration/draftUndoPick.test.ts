import {
  DraftDirection,
  DraftStatus,
  DraftType,
  LeagueRole,
  PickOrder,
  WaiverRule,
} from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { RosterProjectionService } from '@/server/rosters/RosterProjectionService';
import { activateLeagueSeason } from './helpers/leagueSeason';

// A commissioner takes back the last pick of a paused draft. Two teams, snake order, four picks.
const FIXTURE = {
  leagueId: 'integration-undo-pick-league',
  draftId: 'integration-undo-pick-draft',
  settingsId: 'integration-undo-pick-settings',
} as const;
const userIds = ['integration-undo-pick-user-1', 'integration-undo-pick-user-2'];
const memberIds = ['integration-undo-pick-member-1', 'integration-undo-pick-member-2'];
const playerIds = [
  'integration-undo-pick-player-1',
  'integration-undo-pick-player-2',
  'integration-undo-pick-player-3',
  'integration-undo-pick-player-4',
];
const QUEUED_PLAYER_ID = playerIds[3];
const SCHEDULING_VERSION = 4;

async function removeFixture(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.socialOutboxEvent.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.socialMessage.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.leagueCompetitionAudit.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.draftEvent.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.preDraftQueue.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.pick.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.draftOrder.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.draft.deleteMany({ where: { id: FIXTURE.draftId } });
    await tx.leagueMember.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.league.deleteMany({ where: { id: FIXTURE.leagueId } });
    await tx.leagueSettings.deleteMany({ where: { id: FIXTURE.settingsId } });
    await tx.pushDevice.deleteMany({ where: { userId: { in: userIds } } });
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
        email: `integration-undo-pick-${index + 1}@statly.local`,
        passwordHash: 'integration-only',
        displayName: `Integration Undo ${index + 1}`,
        timeZone: 'Australia/Melbourne',
      })),
    });
    await tx.player.createMany({
      data: playerIds.map((id, index) => ({
        id,
        name: `Integration Undo Player ${index + 1}`,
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
        name: 'Integration Undo Pick League',
        inviteCode: 'INTUNDO1',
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
        teamName: `Integration Undo Team ${index + 1}`,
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

const service = new DraftApplicationService(new RosterProjectionService(prisma));
const { draftId } = FIXTURE;
const pick = (team: number, playerId: string) =>
  service.makePick({ draftId, actorUserId: userIds[team], playerId });
const undo = (overall: number, team = 0) =>
  service.undoLastPick({ draftId, actorUserId: userIds[team], overall });
const pause = () => service.pauseDraft({ draftId, actorUserId: userIds[0] });
const picks = () =>
  prisma.pick.findMany({
    where: { draftId },
    orderBy: { overall: 'asc' },
    select: { overall: true, memberId: true, playerId: true },
  });

describe('undoing the last draft pick', () => {
  beforeEach(async () => {
    await removeFixture();
    await seedFixture(60_000);
  });
  afterAll(removeFixture);

  it('gives the pick back to its team with a full clock, and lets the player be drafted again', async () => {
    await pick(0, playerIds[0]);
    await pick(1, playerIds[1]);
    await pause();

    const result = await undo(2);

    expect(result).toMatchObject({ currentPick: 2, events: ['draft:pick-undone'] });
    expect(await picks()).toEqual([{ overall: 1, memberId: memberIds[0], playerId: playerIds[0] }]);
    expect(
      await prisma.draft.findUniqueOrThrow({
        where: { id: draftId },
        select: { status: true, currentPick: true, round: true, pausedRemainingSeconds: true },
      })
    ).toEqual({ status: 'PAUSED', currentPick: 2, round: 1, pausedRemainingSeconds: 60 });

    expect(
      await prisma.leagueCompetitionAudit.findMany({
        where: { leagueId: FIXTURE.leagueId, eventType: 'DRAFT_PICK_UNDONE' },
        select: { actorMemberId: true, payloadJson: true },
      })
    ).toEqual([
      {
        actorMemberId: memberIds[0],
        payloadJson: expect.objectContaining({ overall: 2, playerId: playerIds[1], auto: false }),
      },
    ]);
    expect(
      await prisma.socialMessage.findMany({
        where: { leagueId: FIXTURE.leagueId },
        select: { content: true },
      })
    ).toContainEqual({
      content:
        'Commissioner Integration Undo Team 1 undid pick 2: Integration Undo Team 2 had drafted Integration Undo Player 2.',
    });

    await service.resumeDraft({ draftId, actorUserId: userIds[0] });
    await pick(1, playerIds[2]);
    await pick(1, playerIds[1]);
    expect((await picks()).map((row) => row.playerId)).toEqual([
      playerIds[0],
      playerIds[2],
      playerIds[1],
    ]);
  });

  it('alerts the next coach again when the pick is made a second time', async () => {
    await prisma.pushDevice.createMany({
      data: userIds.map((userId) => ({
        userId,
        token: `ExponentPushToken[undo-${userId}]`,
        platform: 'ios',
      })),
    });
    const alerted = () =>
      prisma.notificationDelivery.findMany({
        where: { leagueId: FIXTURE.leagueId, eventKey: { startsWith: `draft:${draftId}:on-the` } },
        select: { userId: true },
      });
    await pick(0, playerIds[0]);
    expect(await alerted()).toEqual([{ userId: userIds[1] }]);
    await pause();
    await undo(1);
    expect(await alerted()).toEqual([]);
    await service.resumeDraft({ draftId, actorUserId: userIds[0] });
    await pick(0, playerIds[2]);
    expect(await alerted()).toContainEqual({ userId: userIds[1] });
  });

  it('takes back one pick for a double click, and the one before it only when asked', async () => {
    await pick(0, playerIds[0]);
    await pick(1, playerIds[1]);
    await pause();

    const both = await Promise.allSettled([undo(2), undo(2)]);
    expect(both.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect((await picks()).map((row) => row.overall)).toEqual([1]);

    await undo(1);
    expect(await picks()).toEqual([]);
    await expect(undo(1)).rejects.toThrow('There is no pick to undo');
  });

  it('is refused while the clock runs, to a coach who is not a commissioner, and for a kept player', async () => {
    await pick(0, playerIds[0]);
    await expect(undo(1)).rejects.toThrow('Pause the draft before you undo a pick');
    await pause();
    await expect(undo(1, 1)).rejects.toThrow('Commissioner access required');
    await prisma.pick.updateMany({ where: { draftId }, data: { isKeeper: true } });
    await expect(undo(1)).rejects.toThrow('There is no pick to undo');
    expect(await picks()).toHaveLength(1);
  });
});
