/**
 * Deleting a Statly account while it is in fantasy leagues. A running draft (started, not finished)
 * refuses the deletion before anything changes. Before the draft, the team leaves the draft order
 * and a departing Bloodsucker is cleared. A league the account owned passes to an active
 * co-commissioner, else the manager who joined first, so someone can still run it. A fixture already
 * published before the draft is withdrawn, so the league can take a new team and publish again.
 */
import {
  DraftDirection,
  DraftStatus,
  DraftType,
  LeagueRole,
  PickOrder,
  WaiverRule,
} from '@prisma/client';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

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
vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { deleteUser: vi.fn() },
  firebaseAdminIsDisabled: () => true,
}));

import { prisma } from '@/lib/prisma';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import { publishCompetition } from '@/server/leagues/competitionService';
import { loadLineupRoundSummaries } from '@/server/leagues/lineupService';
import {
  loadLeagueMatchupReadModel,
  recalculateLeagueRoundMatchups,
} from '@/server/leagues/matchupReadModel';
import { joinLeague } from '@/server/leagues/memberCommands';
import { getAuthorizedLeagueSeasonState } from '@/server/leagues/seasonState';
import { activateLeagueSeason } from './helpers/leagueSeason';

const P = 'int-acctdel';
const LEAGUE = `${P}-league`;
const LEAGUE_NAME = 'Account deletion league';
const DRAFT = `${P}-draft`;
const SETTINGS = `${P}-settings`;
const users = [1, 2, 3].map((n) => `${P}-user-${n}`);
const members = [1, 2, 3].map((n) => `${P}-member-${n}`);
// Two more teams, so a published league still has the four a competition needs after one leaves,
// and a coach who is not in the league yet.
const extraUsers = [4, 5].map((n) => `${P}-user-${n}`);
const extraMembers = [4, 5].map((n) => `${P}-member-${n}`);
const NEW_COACH = `${P}-user-new`;
// Sorts before LEAGUE, so deletion reaches it first.
const EARLIER = `${P}-a-league`;

async function removeFixture() {
  await prisma.$transaction(async (tx) => {
    const leagueIds = [LEAGUE, EARLIER];
    await tx.leagueTradeThread.deleteMany({ where: { leagueId: { in: leagueIds } } });
    await tx.leagueCompetitionAudit.deleteMany({ where: { leagueId: { in: leagueIds } } });
    await tx.draftOrder.deleteMany({ where: { draft: { leagueId: { in: leagueIds } } } });
    await tx.draft.deleteMany({ where: { leagueId: { in: leagueIds } } });
    await tx.leagueMember.deleteMany({ where: { leagueId: { in: leagueIds } } });
    await tx.league.deleteMany({ where: { id: { in: leagueIds } } });
    await tx.leagueSettings.deleteMany({
      where: { id: { in: [SETTINGS, `${EARLIER}-settings`] } },
    });
    await tx.session.deleteMany({ where: { userId: { in: users } } });
    await tx.user.deleteMany({ where: { id: { in: [...users, ...extraUsers, NEW_COACH] } } });
  });
}

async function seed(status: DraftStatus, options: { bloodsucker?: string } = {}) {
  const now = new Date();
  const started = status !== DraftStatus.SCHEDULED;
  await prisma.$transaction(async (tx) => {
    await tx.user.createMany({
      data: users.map((id, i) => ({
        id,
        email: `${P}-${i}@statly.local`,
        passwordHash: 'x',
        displayName: `Coach ${i}`,
      })),
    });
    await tx.leagueSettings.create({
      data: {
        id: SETTINGS,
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
        leagueFormat: options.bloodsucker ? 'BLOODSUCKER' : 'STANDARD',
      },
    });
    await tx.league.create({
      data: {
        id: LEAGUE,
        name: LEAGUE_NAME,
        inviteCode: 'INTACCT1',
        ownerId: users[0],
        settingsId: SETTINGS,
        categoriesJson: [],
      },
    });
    await tx.leagueMember.createMany({
      data: members.map((id, i) => ({
        id,
        leagueId: LEAGUE,
        userId: users[i],
        role: i === 0 ? LeagueRole.OWNER : LeagueRole.MANAGER,
        teamName: `Team ${i + 1}`,
        draftSlot: i + 1,
        joinedAt: new Date(now.getTime() + i * 1000),
      })),
    });
    if (options.bloodsucker) {
      await tx.leagueSettings.update({
        where: { id: SETTINGS },
        data: { bloodsuckerMemberId: options.bloodsucker },
      });
    }
    await tx.draft.create({
      data: {
        id: DRAFT,
        leagueId: LEAGUE,
        seasonId: await activateLeagueSeason(tx, LEAGUE),
        status,
        currentPick: 1,
        totalPicks: 6,
        round: 1,
        direction: DraftDirection.FORWARD,
        lobbyStatus: started ? 'LIVE' : 'COUNTDOWN',
        startedAt: started ? now : null,
      },
    });
    const drafters = members.filter((id) => id !== options.bloodsucker);
    await tx.draftOrder.createMany({
      data: drafters.map((memberId, i) => ({ draftId: DRAFT, memberId, slot: i + 1 })),
    });
  });
}

/** A second league the second and third coaches are in, owned by the second. */
async function seedEarlierLeague() {
  await prisma.leagueSettings.create({
    data: {
      id: `${EARLIER}-settings`,
      rosterSize: 2,
      benchSize: 0,
      maxTeams: 3,
      pickSeconds: 60,
      positionLimitsJson: {},
      draftType: DraftType.SNAKE,
      pickOrder: PickOrder.MANUAL,
      waiverRule: WaiverRule.ROLLING,
      startAt: new Date(),
      timeZone: 'Australia/Melbourne',
    },
  });
  await prisma.league.create({
    data: {
      id: EARLIER,
      name: 'Earlier league',
      inviteCode: 'INTACCT2',
      ownerId: users[1],
      settingsId: `${EARLIER}-settings`,
      categoriesJson: [],
    },
  });
  await prisma.leagueMember.createMany({
    data: [1, 2].map((i) => ({
      id: `${EARLIER}-member-${i}`,
      leagueId: EARLIER,
      userId: users[i],
      role: i === 1 ? LeagueRole.OWNER : LeagueRole.MANAGER,
      teamName: `Earlier team ${i}`,
      draftSlot: i,
    })),
  });
}

const order = async () =>
  (
    await prisma.draftOrder.findMany({
      where: { draftId: DRAFT },
      orderBy: { slot: 'asc' },
      select: { memberId: true, slot: true },
    })
  ).map((row) => `${row.slot}:${row.memberId}`);
const league = () =>
  prisma.league.findUniqueOrThrow({
    where: { id: LEAGUE },
    select: {
      ownerId: true,
      settings: { select: { bloodsuckerMemberId: true } },
      members: { orderBy: { id: 'asc' }, select: { id: true, role: true, isActive: true } },
    },
  });

beforeEach(async () => {
  publishHook.duringPublish = null;
  await removeFixture();
});
afterAll(removeFixture);

describe('deleting an account that is in a fantasy league', () => {
  it("clears the coach's nickname from the imported team they claimed", async () => {
    await seed(DraftStatus.COMPLETED);
    await prisma.leagueMigrationSlot.create({
      data: {
        leagueId: LEAGUE,
        teamName: 'Bontempelli FC',
        placeholderCoach: 'Bazza',
        status: 'CLAIMED',
        claimedByMemberId: members[1],
        claimedAt: new Date(),
      },
    });

    await deleteAccountForUser(users[1]);

    expect(
      await prisma.leagueMigrationSlot.findFirstOrThrow({ where: { leagueId: LEAGUE } })
    ).toMatchObject({ teamName: 'Deleted team', placeholderCoach: null, status: 'CLAIMED' });
  });

  it('takes the nickname off the invite when the team is free to claim again', async () => {
    await seed(DraftStatus.SCHEDULED);
    await prisma.leagueMigrationSlot.create({
      data: {
        leagueId: LEAGUE,
        teamName: 'Bontempelli FC',
        placeholderCoach: 'Bazza',
        status: 'CLAIMED',
        claimedByMemberId: members[1],
        claimedAt: new Date(),
      },
    });

    await deleteAccountForUser(users[1]);

    expect(
      await prisma.leagueMigrationSlot.findFirstOrThrow({ where: { leagueId: LEAGUE } })
    ).toMatchObject({ teamName: 'Bontempelli FC', placeholderCoach: null, status: 'UNCLAIMED' });
  });

  it.each([
    ['a manager', DraftStatus.LIVE, 1],
    ['the owner', DraftStatus.PAUSED, 0],
  ])('refuses %s while the draft is %s and changes nothing', async (_who, status, index) => {
    await seed(status);

    const result = await deleteAccountForUser(users[index]);

    expect(result).toMatchObject({ prismaOutcome: 'draft-running', firebaseDeleted: false });
    expect(result.prismaOutcome === 'draft-running' && result.message).toContain(LEAGUE_NAME);
    const after = await league();
    expect(after.ownerId).toBe(users[0]);
    expect(after.members.every((member) => member.isActive)).toBe(true);
    expect(await order()).toEqual([`1:${members[0]}`, `2:${members[1]}`, `3:${members[2]}`]);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: users[index] } });
    expect(user.displayName).toBe(`Coach ${index}`);
  });

  it('rolls back a league it already handled when a later league refuses', async () => {
    await seed(DraftStatus.LIVE);
    await seedEarlierLeague();
    await prisma.session.create({
      data: { userId: users[1], jwtId: `${P}-jwt`, expiresAt: new Date(Date.now() + 86_400_000) },
    });

    const result = await deleteAccountForUser(users[1]);

    expect(result.prismaOutcome).toBe('draft-running');
    const earlier = await prisma.league.findUniqueOrThrow({
      where: { id: EARLIER },
      select: { ownerId: true, members: { select: { isActive: true, draftSlot: true } } },
    });
    expect(earlier.ownerId).toBe(users[1]);
    expect(earlier.members.every((member) => member.isActive)).toBe(true);
    expect(await prisma.session.count({ where: { userId: users[1] } })).toBe(1);
  });

  it('closes every open trade with the coach, in each of their leagues, and no other', async () => {
    await seed(DraftStatus.COMPLETED);
    await seedEarlierLeague();
    await activateLeagueSeason(prisma, EARLIER);
    const openTrade = async (
      leagueId: string,
      [proposerMemberId, recipientMemberId]: [string, string],
      status: 'OPEN' | 'PENDING_VETO_REVIEW' = 'OPEN'
    ) => {
      const { activeSeasonId } = await prisma.league.findUniqueOrThrow({
        where: { id: leagueId },
        select: { activeSeasonId: true },
      });
      const thread = await prisma.leagueTradeThread.create({
        data: {
          leagueId,
          seasonId: activeSeasonId!,
          memberOneId: proposerMemberId,
          memberTwoId: recipientMemberId,
          status,
        },
      });
      const offer = await prisma.leagueTradeOffer.create({
        data: {
          threadId: thread.id,
          sequence: 1,
          proposerMemberId,
          recipientMemberId,
          status: status === 'OPEN' ? 'PROPOSED' : 'ACCEPTED',
          expiresAt: new Date(Date.now() + 72 * 3_600_000),
          reviewMode: 'VETO',
          reviewHours: 24,
          vetoThreshold: 1,
        },
      });
      await prisma.leagueTradeThread.update({
        where: { id: thread.id },
        data: { currentOfferId: offer.id },
      });
      return thread.id;
    };
    const closing = [
      await openTrade(LEAGUE, [members[0], members[1]]),
      await openTrade(LEAGUE, [members[1], members[2]]),
      await openTrade(LEAGUE, [members[2], members[1]], 'PENDING_VETO_REVIEW'),
      await openTrade(EARLIER, [`${EARLIER}-member-2`, `${EARLIER}-member-1`]),
    ];
    const between = await openTrade(LEAGUE, [members[0], members[2]]);

    await deleteAccountForUser(users[1]);

    const threads = await prisma.leagueTradeThread.findMany({
      where: { id: { in: closing } },
      include: { currentOffer: true, events: true, outboxEvents: true },
    });
    expect(threads).toHaveLength(4);
    for (const thread of threads) {
      expect(thread).toMatchObject({
        status: 'INVALIDATED',
        currentOffer: { status: 'INVALIDATED' },
        events: [{ eventType: 'INVALIDATED', reasonCode: 'PARTICIPANT_INACTIVE' }],
        outboxEvents: [{ eventType: 'trade:invalidated', leagueId: thread.leagueId }],
      });
      expect(thread.resolvedAt).not.toBeNull();
    }
    await expect(
      prisma.leagueTradeThread.findUniqueOrThrow({ where: { id: between } })
    ).resolves.toMatchObject({ status: 'OPEN' });
  });

  it('takes a manager out of a draft order that has not started', async () => {
    await seed(DraftStatus.SCHEDULED);

    await expect(deleteAccountForUser(users[1])).resolves.toMatchObject({
      prismaOutcome: 'anonymised',
    });

    expect(await order()).toEqual([`1:${members[0]}`, `2:${members[2]}`]);
    const removed = await prisma.leagueMember.findUniqueOrThrow({ where: { id: members[1] } });
    expect(removed).toMatchObject({ isActive: false, status: 'REMOVED', draftSlot: null });
    expect(removed.leftAt).not.toBeNull();
  });

  it('clears a departing Bloodsucker before the draft', async () => {
    await seed(DraftStatus.SCHEDULED, { bloodsucker: members[2] });

    await deleteAccountForUser(users[2]);

    const after = await league();
    expect(after.settings?.bloodsuckerMemberId).toBeNull();
    expect(await order()).toEqual([`1:${members[0]}`, `2:${members[1]}`]);
  });

  it('hands an owned league to an active co-commissioner first', async () => {
    await seed(DraftStatus.SCHEDULED);
    await prisma.leagueMember.update({
      where: { id: members[2] },
      data: { isCoCommissioner: true },
    });

    await deleteAccountForUser(users[0]);

    const after = await league();
    expect(after.ownerId).toBe(users[2]);
    expect(after.members.map((member) => member.role)).toEqual([
      LeagueRole.MANAGER,
      LeagueRole.MANAGER,
      LeagueRole.OWNER,
    ]);
    expect(await order()).toEqual([`1:${members[1]}`, `2:${members[2]}`]);
  });

  it('mid-season, hands an owned league to the manager who joined first and keeps the order', async () => {
    await seed(DraftStatus.COMPLETED);
    // Team 3 joined before Team 2, so it is next in line.
    await prisma.leagueMember.update({
      where: { id: members[2] },
      data: { joinedAt: new Date(Date.now() - 86_400_000) },
    });

    await expect(deleteAccountForUser(users[0])).resolves.toMatchObject({
      prismaOutcome: 'anonymised',
    });

    const after = await league();
    expect(after.ownerId).toBe(users[2]);
    expect(after.members.find((member) => member.id === members[2])?.role).toBe(LeagueRole.OWNER);
    expect(await order()).toEqual([`1:${members[0]}`, `2:${members[1]}`, `3:${members[2]}`]);
    const audit = await prisma.leagueCompetitionAudit.findMany({
      where: { leagueId: LEAGUE },
      select: { eventType: true },
    });
    expect(audit.map((row) => row.eventType).sort()).toEqual([
      'MEMBER_REMOVED',
      'OWNERSHIP_TRANSFERRED',
    ]);
  });

  it('keeps the owner on a league nobody else is active in', async () => {
    await seed(DraftStatus.COMPLETED);
    await prisma.leagueMember.updateMany({
      where: { id: { in: members.slice(1) } },
      data: { isActive: false, status: 'REMOVED' },
    });

    await expect(deleteAccountForUser(users[0])).resolves.toMatchObject({
      prismaOutcome: 'anonymised',
    });

    expect((await league()).ownerId).toBe(users[0]);
  });
});

/** Five teams and rules that publish: five rounds keep the byes even for four or five teams. */
async function seedFiveTeams(status: DraftStatus = DraftStatus.SCHEDULED) {
  await seed(status);
  await prisma.user.createMany({
    data: extraUsers.map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.leagueMember.createMany({
    data: extraMembers.map((id, i) => ({
      id,
      leagueId: LEAGUE,
      userId: extraUsers[i],
      role: LeagueRole.MANAGER,
      teamName: `Team ${i + 4}`,
      draftSlot: i + 4,
    })),
  });
  await prisma.draftOrder.createMany({
    data: extraMembers.map((memberId, i) => ({ draftId: DRAFT, memberId, slot: i + 4 })),
  });
  await prisma.leagueSettings.update({
    where: { id: SETTINGS },
    data: { rosterSize: 30, maxTeams: 5 },
  });
}

const publish = () =>
  publishCompetition({
    leagueId: LEAGUE,
    actorMemberId: members[0],
    rules: {
      seasonStartAflRound: 1,
      regularSeasonRounds: 5,
      finalsTeams: 0,
      fixtureGenerationMode: 'AUTOMATIC',
      lockPolicy: 'INDIVIDUAL_GAME_START',
      interchangeSlots: 0,
      standingsTieBreakCategory: 'goals',
      excludedAflRounds: [],
    },
  });
const competition = () =>
  prisma.leagueSettings.findUniqueOrThrow({
    where: { id: SETTINGS },
    select: {
      competitionStatus: true,
      competitionPublishedAt: true,
      scoringSettingsLockedAt: true,
      competitionRulesVersion: true,
    },
  });
const WITHDRAWN = {
  competitionStatus: 'SETUP',
  competitionPublishedAt: null,
  scoringSettingsLockedAt: null,
};
const joinNewCoach = () =>
  joinLeague({ leagueId: LEAGUE, userId: NEW_COACH, teamName: 'New team' });
/** Every team named by a fixture stored for the league, whatever its version. */
async function scheduledTeams() {
  const rows = await prisma.leagueMatchup.findMany({ where: { leagueId: LEAGUE } });
  const ids = rows.flatMap((row) => [row.homeMemberId, row.awayMemberId, row.byeMemberId]);
  return [...new Set(ids.filter((id): id is string => id !== null))].sort();
}
const activity = () =>
  prisma.socialMessage.findMany({
    where: { leagueId: LEAGUE, type: 'SYSTEM' },
    select: { content: true, relatedEntityType: true },
  });
const removalAudit = async () =>
  (
    await prisma.leagueCompetitionAudit.findFirstOrThrow({
      where: { leagueId: LEAGUE, eventType: 'MEMBER_REMOVED' },
    })
  ).payloadJson;

/** Waits until a database session is queued behind `pid` for a lock, and returns its id. */
async function sessionBlockedBy(pid: number): Promise<number> {
  for (let attempt = 0; attempt < 150; attempt += 1) {
    const [waiting] = await prisma.$queryRaw<{ pid: number }[]>`
      SELECT pid FROM pg_stat_activity
      WHERE datname = current_database() AND ${pid}::int = ANY(pg_blocking_pids(pid))`;
    if (waiting) return waiting.pid;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`No session queued behind ${pid}`);
}

describe('deleting an account after the fixture is published', () => {
  it('withdraws the fixture before the draft, records it and tells the league', async () => {
    await seedFiveTeams();
    expect(await publish()).toMatchObject({ ok: true, fixtureVersion: 1 });

    await deleteAccountForUser(users[1]);

    expect(await competition()).toEqual({ ...WITHDRAWN, competitionRulesVersion: 2 });
    expect(await removalAudit()).toMatchObject({
      memberId: members[1],
      reason: 'ACCOUNT_DELETED',
      fixtureWithdrawn: true,
    });
    expect(await activity()).toEqual([
      {
        relatedEntityType: 'MEMBER_LEFT',
        content:
          'A coach left the league. The fixture has been withdrawn and the league is open to new teams. The commissioner will publish a new one before the draft.',
      },
    ]);
  });

  it('shows no fixture anywhere until the commissioner publishes again', async () => {
    await seedFiveTeams();
    await publish();

    await deleteAccountForUser(users[1]);

    // The withdrawn rounds are still stored; no reader may return them.
    expect(await prisma.leagueCompetitionRound.count({ where: { leagueId: LEAGUE } })).toBe(5);
    await expect(
      getAuthorizedLeagueSeasonState({ leagueId: LEAGUE, userId: users[0] })
    ).resolves.toMatchObject({ ok: true, data: { competitionStatus: 'SETUP', schedule: [] } });
    await expect(loadLineupRoundSummaries(LEAGUE)).resolves.toEqual([]);
    await expect(
      loadLeagueMatchupReadModel({ leagueId: LEAGUE, userId: users[0], round: 1, canManage: true })
    ).resolves.toMatchObject({ competitionStatus: 'SETUP', availableRounds: [], matchups: [] });
    await expect(
      recalculateLeagueRoundMatchups({ leagueId: LEAGUE, round: 1 })
    ).resolves.toMatchObject({ blocked: 'COMPETITION_NOT_PUBLISHED' });
  });

  it('lets a new coach join, and a new fixture names only the teams now in the league', async () => {
    await seedFiveTeams();
    await publish();
    await expect(joinNewCoach()).resolves.toMatchObject({
      ok: false,
      code: 'competition-published',
    });

    await deleteAccountForUser(users[1]);
    const joined = await joinNewCoach();

    expect(joined).toMatchObject({ ok: true, data: { memberCount: 5, draftSlot: 5 } });
    expect(await publish()).toMatchObject({ ok: true, fixtureVersion: 3 });
    const newMember = joined.ok ? joined.data.member.id : '';
    expect(await scheduledTeams()).toEqual(
      [members[0], members[2], ...extraMembers, newMember].sort()
    );
    expect(await order()).toEqual(
      [members[0], members[2], ...extraMembers, newMember].map((id, i) => `${i + 1}:${id}`)
    );
  });

  it('leaves a league that is still in setup alone, and posts nothing', async () => {
    await seedFiveTeams();

    await deleteAccountForUser(users[1]);

    expect(await competition()).toEqual({ ...WITHDRAWN, competitionRulesVersion: 0 });
    expect(await removalAudit()).not.toHaveProperty('fixtureWithdrawn');
    expect(await activity()).toEqual([]);
  });

  it('keeps the fixture of a league that has drafted', async () => {
    await seedFiveTeams(DraftStatus.COMPLETED);
    await publish();
    const before = await competition();

    await deleteAccountForUser(users[1]);

    expect(before).toMatchObject({ competitionStatus: 'PENDING', competitionRulesVersion: 1 });
    expect(await competition()).toEqual(before);
    expect(await scheduledTeams()).toContain(members[1]);
    expect(await removalAudit()).not.toHaveProperty('fixtureWithdrawn');
    expect(await activity()).toEqual([]);
    await expect(joinNewCoach()).resolves.toMatchObject({ ok: false, code: 'draft-started' });
  });

  it('refuses a publication that read the teams before the deletion', async () => {
    await seedFiveTeams();
    publishHook.duringPublish = () => deleteAccountForUser(users[1]);

    expect(await publish()).toMatchObject({ ok: false });

    expect(await competition()).toMatchObject(WITHDRAWN);
    expect(await scheduledTeams()).toEqual([]);
  });

  it('withdraws a publication that commits while the deletion waits for the league', async () => {
    await seedFiveTeams();
    let deletion: ReturnType<typeof deleteAccountForUser> | undefined;
    let publication: ReturnType<typeof publish> | undefined;

    // Holding the League row queues publication first and the deletion behind it.
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "League" WHERE id = ${LEAGUE} FOR UPDATE`;
      const [{ pid }] = await tx.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`;
      publication = publish();
      const publisher = await sessionBlockedBy(pid);
      deletion = deleteAccountForUser(users[1]);
      await sessionBlockedBy(publisher);
    });

    await expect(publication).resolves.toMatchObject({ ok: true, fixtureVersion: 1 });
    await expect(deletion).resolves.toMatchObject({ prismaOutcome: 'anonymised' });
    expect(await competition()).toEqual({ ...WITHDRAWN, competitionRulesVersion: 2 });
    await expect(joinNewCoach()).resolves.toMatchObject({ ok: true });
  });
});
