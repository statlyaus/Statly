import {
  DraftDirection,
  DraftStatus,
  DraftType,
  LeagueRole,
  PickOrder,
  PrismaClient,
  WaiverRule,
} from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { publishCompetition } from '@/server/leagues/competitionService';
import {
  findPrismaLeagueIdByInviteCode,
  joinLeague,
  removeDeletedAccountFromLeague,
} from '@/server/leagues/memberCommands';
import {
  getLeagueKeepers,
  importPriorRosters,
  saveTeamKeepers,
} from '@/server/leagues/keeperCommands';
import { activateLeagueSeason } from './helpers/leagueSeason';

// Publication looks up AFL round timings; `duringPublish` runs once inside that lookup, after
// publication has read the teams and before it writes the fixtures.
const publishHook = vi.hoisted(() => ({ duringPublish: null as null | (() => Promise<unknown>) }));
vi.mock('@/server/etl/etlRoundData', () => ({
  getRoundMatches: async () => {
    const run = publishHook.duringPublish;
    publishHook.duringPublish = null;
    await run?.();
    return [];
  },
}));

const FIXTURE = {
  leagueId: 'integration-join-command-league',
  draftId: 'integration-join-command-draft',
  settingsId: 'integration-join-command-settings',
  inviteCode: 'INTJOIN1',
} as const;

const userIds = ['owner', 'alpha', 'bravo', 'charlie', 'delta'].map(
  (name) => `integration-join-command-${name}`
);
const [ownerUserId, alphaUserId, bravoUserId, charlieUserId, deltaUserId] = userIds;
const memberIds = [ownerUserId, alphaUserId, bravoUserId].map((userId) => `${userId}-member`);

async function removeFixture(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    await tx.draftOrder.deleteMany({ where: { draftId: FIXTURE.draftId } });
    await tx.draft.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.leagueMember.deleteMany({ where: { leagueId: FIXTURE.leagueId } });
    await tx.league.deleteMany({ where: { id: FIXTURE.leagueId } });
    await tx.leagueSettings.deleteMany({ where: { id: FIXTURE.settingsId } });
    await tx.user.deleteMany({ where: { id: { in: userIds } } });
  });
}

/**
 * Three-team league: the owner and alpha are active, bravo was removed and keeps a history row.
 * Charlie and delta have never used Statly, so they have no Prisma user row yet.
 */
async function seedFixture(): Promise<void> {
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.user.createMany({
      data: [ownerUserId, alphaUserId, bravoUserId].map((id) => ({
        id,
        email: `${id}@statly.local`,
        passwordHash: 'integration-only',
        displayName: id,
        timeZone: 'Australia/Melbourne',
      })),
    });
    await tx.leagueSettings.create({
      data: {
        id: FIXTURE.settingsId,
        rosterSize: 2,
        benchSize: 0,
        maxTeams: 3,
        pickSeconds: 60,
        positionLimitsJson: {},
        draftType: DraftType.SNAKE,
        pickOrder: PickOrder.MANUAL,
        waiverRule: WaiverRule.ROLLING,
        startAt: now,
        timeZone: 'Australia/Melbourne',
      },
    });
    await tx.league.create({
      data: {
        id: FIXTURE.leagueId,
        name: 'Integration Join League',
        inviteCode: FIXTURE.inviteCode,
        ownerId: ownerUserId,
        settingsId: FIXTURE.settingsId,
        categoriesJson: [],
      },
    });
    await tx.leagueMember.createMany({
      data: [
        {
          id: memberIds[0],
          leagueId: FIXTURE.leagueId,
          userId: ownerUserId,
          role: LeagueRole.OWNER,
          teamName: 'Team 1',
          draftSlot: 1,
          joinedAt: now,
        },
        {
          id: memberIds[1],
          leagueId: FIXTURE.leagueId,
          userId: alphaUserId,
          role: LeagueRole.MANAGER,
          teamName: 'Team 2',
          draftSlot: 2,
          joinedAt: now,
        },
        {
          id: memberIds[2],
          leagueId: FIXTURE.leagueId,
          userId: bravoUserId,
          role: LeagueRole.MANAGER,
          teamName: 'Team 3',
          draftSlot: null,
          joinedAt: now,
          leftAt: now,
          isActive: false,
          status: 'REMOVED',
        },
      ],
    });
    await tx.draft.create({
      data: {
        id: FIXTURE.draftId,
        leagueId: FIXTURE.leagueId,
        seasonId: await activateLeagueSeason(tx, FIXTURE.leagueId),
        status: DraftStatus.SCHEDULED,
        lobbyStatus: 'COUNTDOWN',
        currentPick: 1,
        totalPicks: 4,
        round: 1,
        direction: DraftDirection.FORWARD,
      },
    });
    await tx.draftOrder.createMany({
      data: [memberIds[0], memberIds[1]].map((memberId, index) => ({
        draftId: FIXTURE.draftId,
        memberId,
        slot: index + 1,
      })),
    });
  });
}

async function activeMembers() {
  return prisma.leagueMember.findMany({
    where: { leagueId: FIXTURE.leagueId, isActive: true },
    orderBy: { draftSlot: 'asc' },
    select: { id: true, userId: true, draftSlot: true, teamName: true },
  });
}

async function draftOrderUserIds(): Promise<string[]> {
  const rows = await prisma.draftOrder.findMany({
    where: { draftId: FIXTURE.draftId },
    orderBy: { slot: 'asc' },
    select: { member: { select: { userId: true } } },
  });
  return rows.map((row) => row.member.userId);
}

function join(userId: string, teamName?: string) {
  return joinLeague({ leagueId: FIXTURE.leagueId, userId, teamName });
}

describe('league join command', () => {
  beforeEach(async () => {
    await removeFixture();
    await seedFixture();
  });

  afterAll(async () => {
    await removeFixture();
  });

  it('finds a Prisma league by its normalised invite code', async () => {
    expect(await findPrismaLeagueIdByInviteCode(FIXTURE.inviteCode)).toBe(FIXTURE.leagueId);
    expect(await findPrismaLeagueIdByInviteCode('NOSUCHCODE')).toBeNull();
  });

  it('gives the slot freed by a removed team to a new manager and extends the draft order', async () => {
    const result = await join(charlieUserId, 'Charlie FC');

    expect(result).toMatchObject({
      ok: true,
      data: {
        memberCount: 3,
        draftSlot: 3,
        member: {
          leagueId: FIXTURE.leagueId,
          userId: charlieUserId,
          role: 'member',
          teamName: 'Charlie FC',
          isActive: true,
        },
        league: { id: FIXTURE.leagueId, name: 'Integration Join League' },
      },
    });
    expect((await activeMembers()).map((member) => member.userId)).toEqual([
      ownerUserId,
      alphaUserId,
      charlieUserId,
    ]);
    expect(await draftOrderUserIds()).toEqual([ownerUserId, alphaUserId, charlieUserId]);
    expect(await prisma.user.findUnique({ where: { id: charlieUserId } })).not.toBeNull();
  });

  it('refuses a join once every slot is taken', async () => {
    expect((await join(charlieUserId, 'Charlie FC')).ok).toBe(true);

    const result = await join(deltaUserId, 'Delta FC');

    expect(result).toMatchObject({ ok: false, code: 'league-full' });
    expect(
      await prisma.leagueMember.findFirst({
        where: { leagueId: FIXTURE.leagueId, userId: deltaUserId },
      })
    ).toBeNull();
  });

  it('admits exactly one of two managers racing for the last slot', async () => {
    // Separate clients hold separate database connections, as separate web processes would.
    const racers = [new PrismaClient(), new PrismaClient()];
    const results = await Promise.all([
      joinLeague(
        { leagueId: FIXTURE.leagueId, userId: charlieUserId, teamName: 'Charlie FC' },
        racers[0]
      ),
      joinLeague(
        { leagueId: FIXTURE.leagueId, userId: deltaUserId, teamName: 'Delta FC' },
        racers[1]
      ),
    ]).finally(() => Promise.all(racers.map((racer) => racer.$disconnect())));

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok)).toEqual([
      expect.objectContaining({ ok: false, code: 'league-full' }),
    ]);
    expect(await activeMembers()).toHaveLength(3);
    expect(await draftOrderUserIds()).toHaveLength(3);
  });

  it('reactivates a removed manager who rejoins, reusing their history row and old name', async () => {
    const result = await join(bravoUserId, 'Team 3');

    expect(result).toMatchObject({
      ok: true,
      data: { member: { id: memberIds[2], teamName: 'Team 3' }, draftSlot: 3 },
    });
    const bravo = await prisma.leagueMember.findUniqueOrThrow({ where: { id: memberIds[2] } });
    expect(bravo).toMatchObject({ isActive: true, status: 'ACTIVE', leftAt: null, draftSlot: 3 });
    expect(
      await prisma.leagueMember.count({
        where: { leagueId: FIXTURE.leagueId, userId: bravoUserId },
      })
    ).toBe(1);
  });

  it('brings a removed co-commissioner back as a plain manager', async () => {
    await prisma.leagueMember.update({
      where: { id: memberIds[2] },
      data: { isCoCommissioner: true },
    });

    await expect(join(bravoUserId, 'Team 3')).resolves.toMatchObject({ ok: true });

    await expect(
      prisma.leagueMember.findUniqueOrThrow({ where: { id: memberIds[2] } })
    ).resolves.toMatchObject({ isActive: true, isCoCommissioner: false });
  });

  it('refuses a manager who is already active in the league', async () => {
    expect(await join(alphaUserId, 'Alpha Again')).toMatchObject({
      ok: false,
      code: 'already-member',
    });
  });

  it('tells a manager they are already in even after the draft has started', async () => {
    await prisma.draft.update({
      where: { id: FIXTURE.draftId },
      data: { status: DraftStatus.LIVE, startedAt: new Date() },
    });

    expect(await join(alphaUserId, 'Alpha Again')).toMatchObject({
      ok: false,
      code: 'already-member',
    });
  });

  it('refuses a code the league no longer uses', async () => {
    expect(
      await joinLeague({
        leagueId: FIXTURE.leagueId,
        userId: charlieUserId,
        inviteCode: 'OLDCODE1',
      })
    ).toMatchObject({ ok: false, code: 'league-not-found' });
    expect(await activeMembers()).toHaveLength(2);
  });

  it('refuses a team name another active team already uses, ignoring case', async () => {
    expect(await join(charlieUserId, ' team 2 ')).toMatchObject({
      ok: false,
      code: 'team-name-taken',
    });
  });

  it('names the team after the league when no name is given', async () => {
    const result = await join(charlieUserId, '   ');

    expect(result).toMatchObject({
      ok: true,
      data: { member: { teamName: 'Integration Join League Team 3' } },
    });
  });

  it('closes joining once the draft has started', async () => {
    await prisma.draft.update({
      where: { id: FIXTURE.draftId },
      data: { status: DraftStatus.LIVE, startedAt: new Date() },
    });

    expect(await join(charlieUserId, 'Charlie FC')).toMatchObject({
      ok: false,
      code: 'draft-started',
    });
    expect(await activeMembers()).toHaveLength(2);
  });

  it.each([
    ['published', { competitionStatus: 'PENDING' as const, competitionPublishedAt: new Date() }],
    ['past setup', { competitionStatus: 'ACTIVE' as const, competitionPublishedAt: null }],
  ])(
    'closes joining once the competition is %s, since the new team would have no fixtures',
    async (_label, data) => {
      await prisma.leagueSettings.update({ where: { id: FIXTURE.settingsId }, data });

      expect(await join(charlieUserId, 'Charlie FC')).toMatchObject({
        ok: false,
        code: 'competition-published',
      });
      expect(await activeMembers()).toHaveLength(2);
      expect(await draftOrderUserIds()).toEqual([ownerUserId, alphaUserId]);
    }
  );

  describe('a departed team’s squad', () => {
    const PLAYER = 'integration-join-command-player';
    const players = ['a', 'b', 'c'].map((name) => `${PLAYER}-${name}`);
    const [ownerMemberId, alphaMemberId, bravoMemberId] = memberIds as [string, string, string];
    const removePlayers = () =>
      prisma.player.deleteMany({ where: { id: { startsWith: `${PLAYER}-` } } });
    const leave = (userId: string) =>
      prisma.$transaction((tx) =>
        removeDeletedAccountFromLeague(tx, { leagueId: FIXTURE.leagueId, userId })
      );
    const squads = async () => {
      const rows = await prisma.leaguePriorRosterPlayer.findMany({
        where: { leagueId: FIXTURE.leagueId },
        orderBy: { playerId: 'asc' },
        select: { playerId: true, member: { select: { userId: true } } },
      });
      return Object.fromEntries(rows.map((row) => [row.playerId, row.member.userId]));
    };
    const posts = () =>
      prisma.socialMessage.findMany({
        where: { leagueId: FIXTURE.leagueId, relatedEntityType: 'SQUAD_INHERITED' },
        select: { content: true },
      });

    beforeEach(async () => {
      await removePlayers();
      await prisma.player.createMany({
        data: players.map((id) => ({
          id,
          name: id,
          position: 'MID',
          club: 'Carlton',
        })),
      });
      await prisma.leagueSettings.update({
        where: { id: FIXTURE.settingsId },
        data: { keeperCount: 2 },
      });
      const { activeSeasonId } = await prisma.league.findUniqueOrThrow({
        where: { id: FIXTURE.leagueId },
      });
      const season = { leagueId: FIXTURE.leagueId, seasonId: activeSeasonId! };
      await prisma.leaguePriorRosterPlayer.createMany({
        data: [alphaMemberId, alphaMemberId, ownerMemberId].map((memberId, index) => ({
          ...season,
          sourceSeasonId: activeSeasonId!,
          memberId,
          playerId: players[index]!,
        })),
      });
      await prisma.leagueKeeper.create({
        data: { ...season, memberId: alphaMemberId, playerId: players[0]! },
      });
    });
    afterAll(removePlayers);

    it('goes to the coach who joins in its place, with the keepers already saved', async () => {
      await leave(alphaUserId);
      await expect(join(charlieUserId, 'Charlie')).resolves.toMatchObject({ ok: true });

      expect(await squads()).toEqual({
        [players[0]!]: charlieUserId,
        [players[1]!]: charlieUserId,
        [players[2]!]: ownerUserId,
      });
      const keepers = await getLeagueKeepers({
        leagueId: FIXTURE.leagueId,
        userId: charlieUserId,
      });
      expect(keepers.teams.find((team) => team.isViewer)).toMatchObject({
        eligibleCount: 2,
        keptPlayers: [{ playerId: players[0] }],
      });
      await expect(
        saveTeamKeepers({
          leagueId: FIXTURE.leagueId,
          userId: charlieUserId,
          playerIds: [players[1]!],
        })
      ).resolves.toBeDefined();
      expect(await posts()).toEqual([
        {
          content:
            'Charlie took over last season’s squad from a team that left. Its keepers can be changed in the Draft tab until they lock.',
        },
      ]);
    });

    it('goes to one coach only, the first to join', async () => {
      await leave(alphaUserId);
      await prisma.leagueSettings.update({
        where: { id: FIXTURE.settingsId },
        data: { maxTeams: 4 },
      });
      await join(charlieUserId, 'Charlie');
      await join(deltaUserId, 'Delta');
      expect(Object.values(await squads())).not.toContain(deltaUserId);
      expect(await posts()).toHaveLength(1);
    });

    it('stays with a coach who left and came back', async () => {
      await leave(alphaUserId);
      await expect(join(alphaUserId, 'Alpha')).resolves.toMatchObject({ ok: true });
      expect((await squads())[players[0]!]).toBe(alphaUserId);
      expect(await posts()).toEqual([]);
    });

    it('waits for whoever claims the imported team it belongs to', async () => {
      const slot = await prisma.leagueMigrationSlot.create({
        data: {
          leagueId: FIXTURE.leagueId,
          teamName: 'Imported',
          status: 'CLAIMED',
          claimedByMemberId: alphaMemberId,
        },
      });
      await prisma.leagueSettings.update({
        where: { id: FIXTURE.settingsId },
        data: { maxTeams: 4 },
      });
      await leave(alphaUserId);

      await expect(join(charlieUserId, 'Charlie')).resolves.toMatchObject({ ok: true });
      expect((await squads())[players[0]!]).toBe(alphaUserId);
      await expect(
        joinLeague({
          leagueId: FIXTURE.leagueId,
          userId: deltaUserId,
          migrationSlotId: slot.id,
        })
      ).resolves.toMatchObject({ ok: true });
      expect((await squads())[players[0]!]).toBe(deltaUserId);
    });

    it('survives a commissioner importing another team’s roster', async () => {
      await leave(alphaUserId);
      await importPriorRosters({
        leagueId: FIXTURE.leagueId,
        userId: ownerUserId,
        rosters: [{ memberId: ownerMemberId, playerIds: [players[1]!, players[2]!] }],
      });
      await join(charlieUserId, 'Charlie');
      expect(await squads()).toEqual({
        [players[0]!]: charlieUserId,
        [players[1]!]: ownerUserId,
        [players[2]!]: ownerUserId,
      });
    });

    it('goes out in the order the teams left', async () => {
      const { activeSeasonId } = await prisma.league.findUniqueOrThrow({
        where: { id: FIXTURE.leagueId },
      });
      // Bravo left before alpha does.
      await prisma.leaguePriorRosterPlayer.updateMany({
        where: { seasonId: activeSeasonId!, playerId: players[2]! },
        data: { memberId: bravoMemberId },
      });
      await leave(alphaUserId);
      await join(charlieUserId, 'Charlie');
      await join(deltaUserId, 'Delta');
      expect(await squads()).toEqual({
        [players[0]!]: deltaUserId,
        [players[1]!]: deltaUserId,
        [players[2]!]: charlieUserId,
      });
    });
  });

  it('makes the next manager the owner of a league everyone has left', async () => {
    for (const userId of [alphaUserId, ownerUserId]) {
      await prisma.$transaction((tx) =>
        removeDeletedAccountFromLeague(tx, { leagueId: FIXTURE.leagueId, userId })
      );
    }

    await expect(
      joinLeague({ leagueId: FIXTURE.leagueId, userId: charlieUserId, teamName: 'Charlie' })
    ).resolves.toMatchObject({ ok: true, data: { member: { role: 'owner' }, memberCount: 1 } });
    await expect(
      joinLeague({ leagueId: FIXTURE.leagueId, userId: deltaUserId, teamName: 'Delta' })
    ).resolves.toMatchObject({ ok: true, data: { member: { role: 'member' } } });

    const league = await prisma.league.findUniqueOrThrow({
      where: { id: FIXTURE.leagueId },
      include: { members: { where: { role: LeagueRole.OWNER } } },
    });
    expect(league.ownerId).toBe(charlieUserId);
    expect(league.members.map((member) => member.userId)).toEqual([charlieUserId]);
  });

  it('reports an unknown league', async () => {
    expect(
      await joinLeague({ leagueId: 'integration-join-command-missing', userId: charlieUserId })
    ).toMatchObject({ ok: false, code: 'league-not-found' });
  });
});

/**
 * Four active teams in a league still in setup, with an active season, ready to publish. A fifth
 * manager can join, and five rounds keep the byes even for four or five teams.
 */
const RACE = {
  leagueId: 'integration-join-publish-league',
  settingsId: 'integration-join-publish-settings',
  seasonId: 'integration-join-publish-season',
} as const;
const raceUserIds = ['owner', 'b', 'c', 'd', 'late'].map(
  (name) => `integration-join-publish-${name}`
);
const lateUserId = raceUserIds[4];
const raceRules = {
  seasonStartAflRound: 1,
  regularSeasonRounds: 5,
  finalsTeams: 0 as const,
  fixtureGenerationMode: 'AUTOMATIC' as const,
  lockPolicy: 'INDIVIDUAL_GAME_START' as const,
  interchangeSlots: 0,
  standingsTieBreakCategory: 'goals' as const,
  excludedAflRounds: [],
};

async function removeRaceFixture(): Promise<void> {
  await prisma.leagueMember.deleteMany({ where: { leagueId: RACE.leagueId } });
  await prisma.league.deleteMany({ where: { id: RACE.leagueId } });
  await prisma.leagueSettings.deleteMany({ where: { id: RACE.settingsId } });
  await prisma.user.deleteMany({ where: { id: { in: raceUserIds } } });
}

async function seedRaceFixture(): Promise<void> {
  const now = new Date();
  await prisma.user.createMany({
    data: raceUserIds.map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'integration-only',
      displayName: id,
      timeZone: 'Australia/Melbourne',
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: RACE.settingsId,
      rosterSize: 30,
      benchSize: 0,
      maxTeams: 6,
      pickSeconds: 60,
      positionLimitsJson: {},
      draftType: DraftType.SNAKE,
      pickOrder: PickOrder.MANUAL,
      waiverRule: WaiverRule.ROLLING,
      startAt: now,
      timeZone: 'Australia/Melbourne',
    },
  });
  await prisma.league.create({
    data: {
      id: RACE.leagueId,
      name: 'Integration Publish League',
      inviteCode: 'INTPUB01',
      ownerId: raceUserIds[0],
      settingsId: RACE.settingsId,
      categoriesJson: ['goals'],
    },
  });
  await prisma.leagueSeason.create({
    data: { id: RACE.seasonId, leagueId: RACE.leagueId, label: '2026', year: 2026 },
  });
  await prisma.league.update({
    where: { id: RACE.leagueId },
    data: { activeSeasonId: RACE.seasonId },
  });
  await prisma.leagueMember.createMany({
    data: raceUserIds.slice(0, 4).map((userId, index) => ({
      id: `${userId}-member`,
      leagueId: RACE.leagueId,
      userId,
      role: index === 0 ? LeagueRole.OWNER : LeagueRole.MANAGER,
      teamName: `Team ${index + 1}`,
      draftSlot: index + 1,
      joinedAt: now,
    })),
  });
}

function publish() {
  return publishCompetition({
    leagueId: RACE.leagueId,
    actorMemberId: `${raceUserIds[0]}-member`,
    rules: raceRules,
  });
}

function joinLate(client?: PrismaClient) {
  return joinLeague({ leagueId: RACE.leagueId, userId: lateUserId, teamName: 'Late FC' }, client);
}

/** Every active team has a fixture once the competition is published, or nothing is published. */
async function expectEveryActiveTeamScheduled(): Promise<void> {
  const settings = await prisma.leagueSettings.findUniqueOrThrow({
    where: { id: RACE.settingsId },
  });
  const active = await prisma.leagueMember.findMany({
    where: { leagueId: RACE.leagueId, isActive: true },
    select: { id: true },
  });
  const matchups = await prisma.leagueMatchup.findMany({ where: { leagueId: RACE.leagueId } });
  if (!settings.competitionPublishedAt) {
    expect(settings.competitionStatus).toBe('SETUP');
    expect(matchups).toEqual([]);
    return;
  }
  const scheduled = new Set(
    matchups.flatMap((matchup) => [matchup.homeMemberId, matchup.awayMemberId, matchup.byeMemberId])
  );
  for (const member of active) expect(scheduled).toContain(member.id);
}

describe('joining while the competition is published', () => {
  beforeEach(async () => {
    publishHook.duringPublish = null;
    await removeRaceFixture();
    await seedRaceFixture();
  });

  afterAll(async () => {
    await removeRaceFixture();
  });

  it('refuses publication when a team joins after it read the teams, so no team misses fixtures', async () => {
    let joined: Awaited<ReturnType<typeof joinLate>> | undefined;
    publishHook.duringPublish = async () => {
      joined = await joinLate();
    };

    const published = await publish();

    expect(joined).toMatchObject({ ok: true });
    expect(published).toMatchObject({ ok: false });
    await expectEveryActiveTeamScheduled();
    // Publishing again schedules the new team too.
    expect(await publish()).toMatchObject({ ok: true });
    await expectEveryActiveTeamScheduled();
  });

  it('either refuses the join or schedules the new team when join and publish race', async () => {
    // A separate client holds a separate database connection, as a separate web process would.
    const racer = new PrismaClient();
    const [joined, published] = await Promise.all([joinLate(racer), publish()]).finally(() =>
      racer.$disconnect()
    );

    expect(joined.ok || published.ok).toBe(true);
    if (!joined.ok) expect(joined).toMatchObject({ code: 'competition-published' });
    await expectEveryActiveTeamScheduled();
  });

  it('opens joining again once a departure before the draft withdraws the fixture', async () => {
    expect(await publish()).toMatchObject({ ok: true });
    expect(await joinLate()).toMatchObject({ ok: false, code: 'competition-published' });

    await prisma.$transaction((tx) =>
      removeDeletedAccountFromLeague(tx, { leagueId: RACE.leagueId, userId: raceUserIds[1] })
    );

    expect(await joinLate()).toMatchObject({ ok: true, data: { memberCount: 4 } });
    expect(await publish()).toMatchObject({ ok: true });
    await expectEveryActiveTeamScheduled();
  });
});
