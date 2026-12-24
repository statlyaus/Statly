import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { startLeagueSeason } from '@/server/leagues/activeSeason';
import { addTestBots, deleteTestLeague } from '@/server/workers/leagueTestBots';

vi.mock('server-only', () => ({}));

const leagueId = 'integration-test-bots-league';
const settingsId = 'integration-test-bots-settings';
const ownerId = 'integrationTestBotsOwner';
const coachId = 'integrationTestBotsCoach';

const members = () =>
  prisma.leagueMember.findMany({
    where: { leagueId },
    orderBy: { draftSlot: 'asc' },
    select: { userId: true, teamName: true, draftSlot: true, isActive: true },
  });
const botUsers = () => prisma.user.count({ where: { id: { startsWith: 'test-bot-' } } });
const rename = (name: string) => prisma.league.update({ where: { id: leagueId }, data: { name } });

async function removeFixture(): Promise<void> {
  await prisma.league.deleteMany({ where: { id: leagueId } });
  await prisma.leagueSettings.deleteMany({ where: { id: settingsId } });
  await prisma.user.deleteMany({
    where: { OR: [{ id: { in: [ownerId, coachId] } }, { id: { startsWith: 'test-bot-' } }] },
  });
}

beforeEach(async () => {
  await removeFixture();
  await prisma.user.createMany({
    data: [ownerId, coachId].map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'integration-only',
      displayName: id,
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: settingsId,
      rosterSize: 2,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 30,
      positionLimitsJson: {},
      draftType: 'SNAKE',
      startAt: new Date(),
      timeZone: 'Australia/Melbourne',
    },
  });
  await prisma.league.create({
    data: {
      id: leagueId,
      name: 'TEST bots',
      inviteCode: 'INTBOTS1',
      ownerId,
      settingsId,
      categoriesJson: [],
      members: { create: { userId: ownerId, role: 'OWNER', teamName: 'Owner', draftSlot: 1 } },
    },
  });
  const seasonId = await prisma.$transaction((tx) => startLeagueSeason(tx, leagueId, new Date()));
  await prisma.draft.create({
    data: { leagueId, seasonId, status: 'SCHEDULED', totalPicks: 8 },
  });
});

afterAll(async () => {
  await removeFixture();
  await prisma.$disconnect();
});

describe('test bots', () => {
  it('fills the league and its draft order, and adds nobody twice', async () => {
    await addTestBots(leagueId, 2);
    await addTestBots(leagueId, 3);

    const joined = await members();
    expect(joined.map(({ teamName }) => teamName).sort()).toEqual([
      'Owner',
      'Test Bot 1',
      'Test Bot 2',
      'Test Bot 3',
    ]);
    expect(joined.map(({ draftSlot }) => draftSlot)).toEqual([1, 2, 3, 4]);
    expect(await prisma.draftOrder.count({ where: { draft: { leagueId } } })).toBe(4);
  });

  it('stops at a full league', async () => {
    await expect(addTestBots(leagueId, 4)).rejects.toThrow('League is full');
  });

  it('refuses a league that is not named as a test', async () => {
    await rename('Statly League 01');
    await expect(addTestBots(leagueId, 1)).rejects.toThrow('Refused');
    await expect(deleteTestLeague(leagueId)).rejects.toThrow('Refused');
    expect(await members()).toHaveLength(1);
  });

  it('refuses an unknown league and a bad count', async () => {
    await expect(addTestBots('no-such-league', 1)).rejects.toThrow('No league');
    await expect(deleteTestLeague('no-such-league')).rejects.toThrow('No league');
    await expect(addTestBots(leagueId, Number.NaN)).rejects.toThrow('must be 1 or more');
  });

  it('deletes the test league and its bots, and keeps the owner', async () => {
    await addTestBots(leagueId, 3);

    expect(await deleteTestLeague(leagueId)).toEqual({ name: 'TEST bots', bots: 3 });

    expect(await prisma.league.count({ where: { id: leagueId } })).toBe(0);
    expect(await prisma.leagueSettings.count({ where: { id: settingsId } })).toBe(0);
    expect(await members()).toEqual([]);
    expect(await botUsers()).toBe(0);
    expect(await prisma.user.count({ where: { id: ownerId } })).toBe(1);
  });

  it('keeps a test league that a real coach has ever joined', async () => {
    await addTestBots(leagueId, 1);
    await prisma.leagueMember.create({
      data: {
        leagueId,
        userId: coachId,
        role: 'MANAGER',
        teamName: 'Coach',
        isActive: false,
        status: 'REMOVED',
      },
    });

    await expect(deleteTestLeague(leagueId)).rejects.toThrow('someone other than the owner');
    expect(await members()).toHaveLength(3);
    expect(await botUsers()).toBe(1);
  });
});
