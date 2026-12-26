import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { startLeagueSeason } from '@/server/leagues/activeSeason';
import { createLeagueTrade } from '@/server/leagues/trades/tradeService';
import { acceptBotTrade, addTestBots, deleteTestLeague } from '@/server/workers/leagueTestBots';

vi.mock('server-only', () => ({}));

const leagueId = 'integration-test-bots-league';
const settingsId = 'integration-test-bots-settings';
const ownerId = 'integrationTestBotsOwner';
const coachId = 'integrationTestBotsCoach';
const playerId = 'integration-test-bots-player';
const ownPlayerId = 'integration-test-bots-own-player';

const members = () =>
  prisma.leagueMember.findMany({
    where: { leagueId },
    orderBy: { draftSlot: 'asc' },
    select: { userId: true, teamName: true, draftSlot: true, isActive: true },
  });
const botUsers = () => prisma.user.count({ where: { id: { startsWith: 'test-bot-' } } });
const rename = (name: string) => prisma.league.update({ where: { id: leagueId }, data: { name } });

async function removeFixture(): Promise<void> {
  await prisma.leagueTradeThread.deleteMany({ where: { leagueId } });
  await prisma.league.deleteMany({ where: { id: leagueId } });
  await prisma.leagueSettings.deleteMany({ where: { id: settingsId } });
  await prisma.player.deleteMany({ where: { id: { in: [playerId, ownPlayerId] } } });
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

  it('deletes a test league that has drafted, traded and posted', async () => {
    await addTestBots(leagueId, 1);
    const [owner, bot] = await prisma.leagueMember.findMany({
      where: { leagueId },
      orderBy: { draftSlot: 'asc' },
    });
    const draft = await prisma.draft.findFirstOrThrow({ where: { leagueId } });
    const seasonId = draft.seasonId;
    await prisma.player.create({
      data: { id: playerId, name: 'Bot Pick', club: 'Statly Test', position: 'MID' },
    });
    await prisma.draft.update({ where: { id: draft.id }, data: { status: 'COMPLETED' } });
    await prisma.pick.create({
      data: { draftId: draft.id, memberId: bot.id, playerId, round: 1, overall: 1, slot: 1 },
    });
    await prisma.leagueRosterPlayer.create({ data: { leagueId, memberId: bot.id, playerId } });
    await prisma.waiverPriority.create({
      data: { leagueId, seasonId, memberId: bot.id, priority: 1 },
    });
    await prisma.leagueTradeThread.create({
      data: {
        leagueId,
        seasonId,
        memberOneId: owner.id,
        memberTwoId: bot.id,
        offers: {
          create: {
            sequence: 1,
            proposerMemberId: owner.id,
            recipientMemberId: bot.id,
            expiresAt: new Date(),
            reviewMode: 'NONE',
            reviewHours: 0,
            vetoThreshold: 0,
            players: {
              create: {
                playerId,
                playerNameSnapshot: 'Bot Pick',
                playerClubSnapshot: 'Statly Test',
                playerPositionSnapshot: 'MID',
                fromMemberId: bot.id,
                toMemberId: owner.id,
              },
            },
          },
        },
      },
    });
    const category = await prisma.socialBoardCategory.create({
      data: { leagueId, seasonId, slug: 'general', name: 'General' },
    });
    await prisma.socialPost.create({
      data: {
        leagueId,
        seasonId,
        categoryId: category.id,
        authorUserId: ownerId,
        authorMemberId: owner.id,
        title: 'Hello',
        body: 'Test',
      },
    });

    await deleteTestLeague(leagueId);

    expect(await members()).toEqual([]);
    expect(await prisma.pick.count({ where: { playerId } })).toBe(0);
    expect(await prisma.leagueTradePlayer.count({ where: { playerId } })).toBe(0);
    expect(await prisma.waiverPriority.count({ where: { leagueId } })).toBe(0);
    expect(await prisma.socialPost.count({ where: { leagueId } })).toBe(0);
    expect(await prisma.player.count({ where: { id: playerId } })).toBe(1);
  });

  describe('answering a trade', () => {
    async function offerTradeToBot() {
      await addTestBots(leagueId, 1);
      // By user, not by draft slot: a join can shuffle the draft order.
      const owner = await prisma.leagueMember.findFirstOrThrow({
        where: { leagueId, userId: ownerId },
      });
      const bot = await prisma.leagueMember.findFirstOrThrow({
        where: { leagueId, userId: { startsWith: 'test-bot-' } },
      });
      await prisma.draft.updateMany({ where: { leagueId }, data: { status: 'COMPLETED' } });
      await prisma.player.createMany({
        data: [
          { id: ownPlayerId, name: 'Own Pick', club: 'Statly Test', position: 'MID' },
          { id: playerId, name: 'Bot Pick', club: 'Statly Test', position: 'MID' },
        ],
      });
      await prisma.leagueRosterPlayer.createMany({
        data: [
          { leagueId, memberId: owner.id, playerId: ownPlayerId },
          { leagueId, memberId: bot.id, playerId },
        ],
      });
      await createLeagueTrade(leagueId, ownerId, {
        recipientMemberId: bot.id,
        sendingPlayerIds: [ownPlayerId],
        receivingPlayerIds: [playerId],
        idempotencyKey: 'integration-test-bots-offer',
      });
      return { owner, bot };
    }
    const holders = async () =>
      Object.fromEntries(
        (await prisma.leagueRosterPlayer.findMany({ where: { leagueId } })).map((row) => [
          row.playerId,
          row.memberId,
        ])
      );

    it('accepts the offer as the bot, swaps the players once, and has nothing left to accept', async () => {
      const { owner, bot } = await offerTradeToBot();

      expect(await acceptBotTrade(leagueId)).toMatchObject({ status: 'COMPLETED' });

      expect(await holders()).toEqual({ [ownPlayerId]: bot.id, [playerId]: owner.id });
      await expect(acceptBotTrade(leagueId)).rejects.toThrow('found 0');
    });

    it('refuses a league that is not named as a test', async () => {
      const { owner, bot } = await offerTradeToBot();
      await rename('Statly League 01');

      await expect(acceptBotTrade(leagueId)).rejects.toThrow('Refused');

      expect(await holders()).toEqual({ [ownPlayerId]: owner.id, [playerId]: bot.id });
    });

    it('reports a trade that can no longer go ahead instead of calling it accepted', async () => {
      const { bot } = await offerTradeToBot();
      await prisma.leagueRosterPlayer.deleteMany({ where: { leagueId, memberId: bot.id } });

      expect(await acceptBotTrade(leagueId)).toMatchObject({ status: 'INVALIDATED' });
    });
  });

  it('keeps a test league that never had a bot', async () => {
    await expect(deleteTestLeague(leagueId)).rejects.toThrow('never had a test bot');
    expect(await members()).toHaveLength(1);
  });

  it('refuses a test league that a real coach has ever joined', async () => {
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

    await expect(addTestBots(leagueId, 2)).rejects.toThrow('someone other than the owner');
    await expect(deleteTestLeague(leagueId)).rejects.toThrow('someone other than the owner');
    expect(await members()).toHaveLength(3);
    expect(await botUsers()).toBe(1);
  });
});
