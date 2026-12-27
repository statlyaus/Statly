/**
 * A commissioner fixes a roster: one player goes to a team, off a team or between teams. Run against
 * PostgreSQL because the roster, the record of it and the league post commit together or not at all.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { prisma } from '@/lib/prisma';
import { correctRoster, loadRosterCorrectionOptions } from '@/server/rosters/rosterCorrection';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const LEAGUE = 'int-roster-fix-league';
const SETTINGS = 'int-roster-fix-settings';
const USERS = ['owner', 'a', 'b'].map((name) => `int-roster-fix-${name}`);
const [OWNER, , USER_B] = USERS as [string, string, string];
const MEMBERS = USERS.map((id) => `${id}-member`);
const [OWN_TEAM, TEAM_A, TEAM_B] = MEMBERS as [string, string, string];
const [ONE, ONE_OLD, TWO, THREE] = ['one', 'one-old', 'two', 'three'].map(
  (name) => `int-roster-fix-${name}`
) as [string, string, string, string];
const PLAYERS = [ONE, ONE_OLD, TWO, THREE];
const NOW = new Date('2026-07-01T00:00:00.000Z');

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS,
    settingsIds: [SETTINGS],
    userIds: USERS,
  });

const fix = (
  playerId: string,
  fromMemberId: string | null,
  toMemberId: string | null,
  more: { userId?: string; reason?: string; playerAliasIds?: string[] } = {}
) =>
  correctRoster({
    leagueId: LEAGUE,
    userId: OWNER,
    playerId,
    playerAliasIds: [],
    fromMemberId,
    toMemberId,
    reason: 'Dropped by mistake',
    now: NOW,
    ...more,
  });

const rosters = async () =>
  Object.fromEntries(
    (
      await prisma.leagueRosterPlayer.findMany({
        where: { leagueId: LEAGUE },
        select: { playerId: true, memberId: true },
      })
    ).map((row) => [row.playerId, row.memberId])
  );
const posts = async () =>
  (
    await prisma.socialMessage.findMany({
      where: { leagueId: LEAGUE },
      orderBy: { createdAt: 'asc' },
      select: { content: true },
    })
  ).map(({ content }) => content);

describe.sequential('a commissioner fixing a roster', () => {
  beforeAll(async () => {
    await removeFixture();
    await prisma.user.createMany({
      data: USERS.map((id) => ({
        id,
        email: `${id}@statly.local`,
        passwordHash: 'x',
        displayName: id,
      })),
    });
    await prisma.player.createMany({
      data: PLAYERS.map((id) => ({
        id,
        name: `Player ${id.slice(15)}`,
        club: 'T',
        position: 'MID',
      })),
    });
    await prisma.leagueSettings.create({
      data: {
        id: SETTINGS,
        rosterSize: 1,
        benchSize: 1,
        maxTeams: 3,
        pickSeconds: 60,
        draftType: 'SNAKE',
        startAt: NOW,
      },
    });
    await prisma.league.create({
      data: {
        id: LEAGUE,
        name: 'Roster fix',
        inviteCode: 'ROSTERFIX',
        ownerId: OWNER,
        settingsId: SETTINGS,
      },
    });
    await prisma.leagueMember.createMany({
      data: MEMBERS.map((id, index) => ({
        id,
        leagueId: LEAGUE,
        userId: USERS[index]!,
        teamName: ['Owners', 'Team A', 'Team B'][index]!,
        role: index === 0 ? ('OWNER' as const) : ('MANAGER' as const),
      })),
    });
    await prisma.draft.create({
      data: {
        id: 'int-roster-fix-draft',
        leagueId: LEAGUE,
        seasonId: await activateLeagueSeason(prisma, LEAGUE),
        status: 'COMPLETED',
        totalPicks: 6,
      },
    });
  });

  beforeEach(async () => {
    await prisma.draft.updateMany({ where: { leagueId: LEAGUE }, data: { status: 'COMPLETED' } });
    await prisma.leagueMember.updateMany({
      where: { leagueId: LEAGUE },
      data: { isCoCommissioner: false },
    });
    await prisma.socialMessage.deleteMany({ where: { leagueId: LEAGUE } });
    await prisma.leagueCompetitionAudit.deleteMany({ where: { leagueId: LEAGUE } });
    await prisma.teamAction.deleteMany({ where: { leagueId: LEAGUE } });
    await prisma.leagueRosterPlayer.deleteMany({ where: { leagueId: LEAGUE } });
    await prisma.leagueRosterPlayer.create({
      data: { leagueId: LEAGUE, memberId: TEAM_A, playerId: ONE, acquiredBy: 'DRAFT' },
    });
  });
  afterAll(removeFixture);

  it('moves a player between teams, with a record and a post that give the reason', async () => {
    await fix(ONE, TEAM_A, TEAM_B, { reason: ' Traded by mistake ' });

    expect(await rosters()).toEqual({ [ONE]: TEAM_B });
    expect(
      await prisma.leagueCompetitionAudit.findMany({
        where: { leagueId: LEAGUE },
        select: { actorMemberId: true, eventType: true, payloadJson: true },
      })
    ).toEqual([
      {
        actorMemberId: OWN_TEAM,
        eventType: 'ROSTER_CORRECTED',
        payloadJson: expect.objectContaining({
          playerId: ONE,
          fromMemberId: TEAM_A,
          toMemberId: TEAM_B,
          reason: 'Traded by mistake',
        }),
      },
    ]);
    expect(await posts()).toEqual([
      'Commissioner Owners moved Player one from Team A to Team B. Reason: Traded by mistake',
    ]);
  });

  it('takes a player off a team onto waivers, then puts them straight back', async () => {
    await fix(ONE, TEAM_A, null);
    expect(await rosters()).toEqual({});
    expect(
      await prisma.teamAction.findMany({
        where: { leagueId: LEAGUE },
        select: { actionType: true, memberId: true, details: true },
      })
    ).toEqual([
      {
        actionType: 'DROP_PLAYER',
        memberId: TEAM_A,
        details: { playerId: ONE, commissionerCorrection: true },
      },
    ]);

    await fix(ONE, null, TEAM_A);
    expect(await rosters()).toEqual({ [ONE]: TEAM_A });
    expect(await posts()).toEqual([
      'Commissioner Owners moved Player one from Team A to waivers. Reason: Dropped by mistake',
      'Commissioner Owners moved Player one from the player pool to Team A. Reason: Dropped by mistake',
    ]);
  });

  it('finds a player a roster still holds under an old id, and never adds them twice', async () => {
    await prisma.leagueRosterPlayer.updateMany({
      where: { leagueId: LEAGUE },
      data: { playerId: ONE_OLD },
    });
    const alias = { playerAliasIds: [ONE_OLD] };
    await expect(fix(ONE, null, TEAM_B, alias)).rejects.toMatchObject({ code: 'ROSTER_CHANGED' });
    await fix(ONE, TEAM_A, TEAM_B, alias);
    expect(await rosters()).toEqual({ [ONE_OLD]: TEAM_B });
  });

  it('is refused to coaches, on the commissioner’s own team, and without a reason', async () => {
    await expect(fix(ONE, TEAM_A, null, { userId: USER_B })).rejects.toMatchObject({ status: 403 });
    await expect(loadRosterCorrectionOptions(LEAGUE, USER_B)).rejects.toMatchObject({
      status: 403,
    });
    await expect(fix(ONE, TEAM_A, OWN_TEAM)).rejects.toMatchObject({ code: 'OWN_TEAM' });
    await expect(fix(ONE, TEAM_A, TEAM_B, { reason: '  ' })).rejects.toMatchObject({ status: 400 });
    await expect(fix(ONE, TEAM_A, 'another-league-member')).rejects.toMatchObject({ status: 404 });
    expect(await rosters()).toEqual({ [ONE]: TEAM_A });
    expect(await posts()).toEqual([]);

    // A co-commissioner can fix the owner's team.
    await prisma.leagueMember.update({ where: { id: TEAM_B }, data: { isCoCommissioner: true } });
    await fix(ONE, TEAM_A, OWN_TEAM, { userId: USER_B });
    expect(await rosters()).toEqual({ [ONE]: OWN_TEAM });
  });

  it('is refused for a full team, a player who has moved, and before the draft is done', async () => {
    await fix(TWO, null, TEAM_A);
    await expect(fix(THREE, null, TEAM_A)).rejects.toMatchObject({ code: 'ROSTER_FULL' });
    await expect(fix(ONE, TEAM_B, null)).rejects.toMatchObject({ code: 'ROSTER_CHANGED' });

    await prisma.draft.updateMany({ where: { leagueId: LEAGUE }, data: { status: 'PAUSED' } });
    await expect(fix(ONE, TEAM_A, TEAM_B)).rejects.toMatchObject({ code: 'CLOSED' });
    expect(await loadRosterCorrectionOptions(LEAGUE, OWNER)).toEqual({
      teams: [
        { memberId: TEAM_A, teamName: 'Team A', count: 2 },
        { memberId: TEAM_B, teamName: 'Team B', count: 0 },
      ],
      capacity: 2,
      closedReason: expect.any(String),
    });
  });

  it('settles two fixes of the same player at once: one wins, the other is told', async () => {
    const both = await Promise.allSettled([fix(ONE, TEAM_A, TEAM_B), fix(ONE, TEAM_A, null)]);
    expect(both.map(({ status }) => status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(both.find(({ status }) => status === 'rejected')).toMatchObject({
      reason: { code: 'ROSTER_CHANGED' },
    });
    expect(await posts()).toHaveLength(1);
  });
});
