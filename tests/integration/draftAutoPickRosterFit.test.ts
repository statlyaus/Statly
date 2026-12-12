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
import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';
import { RosterProjectionService } from '@/server/rosters/RosterProjectionService';
import { activateLeagueSeason } from './helpers/leagueSeason';

const FIXTURE = {
  leagueId: 'integration-autopick-fit-league',
  draftId: 'integration-autopick-fit-draft',
  settingsId: 'integration-autopick-fit-settings',
  userId: 'integration-autopick-fit-user',
  memberId: 'integration-autopick-fit-member',
} as const;

// Queue order: three rucks, then a defender. One ruck spot and one bench spot exist.
const queued = [
  { id: 'integration-autopick-fit-ruck-a', position: 'RUC' },
  { id: 'integration-autopick-fit-ruck-b', position: 'RUC' },
  { id: 'integration-autopick-fit-ruck-c', position: 'RUC' },
  { id: 'integration-autopick-fit-def-a', position: 'DEF' },
];

async function removeFixture(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.leagueRosterPlayer.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.waiverPriority.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.preDraftQueue.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.draftEvent.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.pick.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.draftOrder.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.draft.deleteMany({ where: { id: FIXTURE.draftId } });
    await tx.leagueMember.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.league.deleteMany({ where: { id: FIXTURE.leagueId } });
    await tx.leagueSettings.deleteMany({ where: { id: FIXTURE.settingsId } });
    await tx.user.deleteMany({ where: { id: FIXTURE.userId } });
    await tx.player.deleteMany({ where: { id: { in: queued.map((player) => player.id) } } });
  });
}

async function seedFixture(): Promise<void> {
  const startedAt = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.user.create({
      data: {
        id: FIXTURE.userId,
        email: 'integration-autopick-fit@statly.local',
        passwordHash: 'integration-only',
        displayName: 'Integration Auto-Pick',
        timeZone: 'Australia/Melbourne',
      },
    });
    await tx.player.createMany({
      data: queued.map((player) => ({
        id: player.id,
        name: player.id,
        club: 'Integration FC',
        position: player.position,
        active: true,
      })),
    });
    await tx.leagueSettings.create({
      data: {
        id: FIXTURE.settingsId,
        rosterSize: 4,
        benchSize: 1,
        maxTeams: 1,
        pickSeconds: 60,
        allowAutoPick: true,
        positionLimitsJson: { DEF: 1, MID: 1, RUC: 1, FWD: 1, BENCH: 1 },
        autoPickRulesJson: { enabled: true },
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
        name: 'Integration Auto-Pick Fit League',
        inviteCode: 'INTFIT01',
        ownerId: FIXTURE.userId,
        settingsId: FIXTURE.settingsId,
        categoriesJson: [],
        createdAt: startedAt,
      },
    });
    await activateLeagueSeason(tx, FIXTURE.leagueId);
    await tx.leagueMember.create({
      data: {
        id: FIXTURE.memberId,
        leagueId: FIXTURE.leagueId,
        userId: FIXTURE.userId,
        role: LeagueRole.OWNER,
        teamName: 'Integration Auto-Pick Team',
        draftSlot: 1,
        joinedAt: startedAt,
      },
    });
    await tx.draft.create({
      data: {
        id: FIXTURE.draftId,
        leagueId: FIXTURE.leagueId,
        status: DraftStatus.LIVE,
        currentPick: 1,
        totalPicks: 5,
        round: 1,
        direction: DraftDirection.FORWARD,
        lobbyStatus: 'LIVE',
        lobbyOpenAt: startedAt,
        startedAt,
        pickStartedAt: startedAt,
        pickDeadlineAt: new Date(startedAt.getTime() + 60_000),
      },
    });
    await tx.draftOrder.create({
      data: { draftId: FIXTURE.draftId, memberId: FIXTURE.memberId, slot: 1 },
    });
    await tx.preDraftQueue.createMany({
      data: queued.map((player, index) => ({
        draftId: FIXTURE.draftId,
        memberId: FIXTURE.memberId,
        playerId: player.id,
        rank: index + 1,
      })),
    });
  });
}

describe('draft auto-pick roster fit', () => {
  beforeAll(async () => {
    await removeFixture();
    await seedFixture();
  });

  afterAll(async () => {
    await removeFixture();
  });

  it('skips a queued ruck once the ruck and bench spots are full', async () => {
    const service = new DraftApplicationService(new RosterProjectionService(prisma));
    const picked: string[] = [];
    for (let pick = 0; pick < 3; pick += 1) {
      const result = await service.autoPick({
        draftId: FIXTURE.draftId,
        actorUserId: FIXTURE.userId,
      });
      picked.push(result.data.pick.player.id);
      expect(result.data.wasQueued).toBe(true);
    }

    expect(picked).toEqual([
      'integration-autopick-fit-ruck-a',
      'integration-autopick-fit-ruck-b',
      'integration-autopick-fit-def-a',
    ]);
    await expect(
      prisma.preDraftQueue.findMany({
        where: { draftId: FIXTURE.draftId },
        select: { playerId: true },
      })
    ).resolves.toEqual([{ playerId: 'integration-autopick-fit-ruck-c' }]);
  });
});
