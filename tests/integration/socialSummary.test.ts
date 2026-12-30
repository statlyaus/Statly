/**
 * The league social summary is one SQL statement (`readSummaryRow`), so its access rules, filters and
 * ordering are checked here on PostgreSQL. The connection runs in Sydney time: `SocialMute` times
 * have no zone, and a server that is not on UTC must still read them as UTC.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const url = new URL(process.env.DATABASE_URL!);
  url.searchParams.set('options', '-c TimeZone=Australia/Sydney');
  process.env.DATABASE_URL = url.toString();
});

import type { Prisma } from '@prisma/client';

import { prisma } from '@/lib/prisma';
import { getLeagueSocialSummary } from '@/server/leagues/social/socialQueries';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const P = 'int-social-summary';
const LEAGUE = `${P}-league`;
const SETTINGS = `${P}-settings`;
const [OWNER, ANN, BEN, CAL] = ['owner', 'ann', 'ben', 'cal'].map((name) => `${P}-${name}`);
const OUTSIDER = `${P}-outsider`;
const MEMBERS = [OWNER, ANN, BEN, CAL];
const member = (userId: string) => `${userId}-member`;
const HOUR = 60 * 60 * 1000;
const hoursFromNow = (hours: number) => new Date(Date.now() + hours * HOUR);
const summary = (userId = ANN) => getLeagueSocialSummary(LEAGUE, userId);

let seasonId = '';

const removeFixture = async () => {
  await prisma.socialBlock.deleteMany({ where: { blockerUserId: { in: MEMBERS } } });
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS],
    userIds: [...MEMBERS, OUTSIDER],
  });
};

const updateAnn = (data: Prisma.LeagueMemberUpdateInput) =>
  prisma.leagueMember.update({ where: { id: member(ANN) }, data });

async function addEvent(
  channel: 'CHAT' | 'BOARD' | 'ACTIVITY',
  event: Partial<Prisma.SocialOutboxEventUncheckedCreateInput> = {}
): Promise<number> {
  const created = await prisma.socialOutboxEvent.create({
    data: {
      leagueId: LEAGUE,
      seasonId,
      channel,
      actorUserId: BEN,
      eventType: 'social:message',
      aggregateType: 'message',
      aggregateId: 'x',
      payloadJson: {},
      ...event,
    },
  });
  return created.sequence;
}

/** A DM between Ann and Ben with one message from Ben. */
async function seedDm(ann: { leftAt?: Date; mutedAt?: Date; lastReadSequence?: number } = {}) {
  const scope = { leagueId: LEAGUE, seasonId };
  const { id } = await prisma.socialConversation.create({ data: { ...scope, kind: 'DM' } });
  await prisma.socialConversationMember.createMany({
    data: [
      { ...scope, conversationId: id, userId: ANN, memberId: member(ANN), ...ann },
      { ...scope, conversationId: id, userId: BEN, memberId: member(BEN) },
    ],
  });
  return addEvent('CHAT', { conversationId: id });
}

beforeEach(async () => {
  await removeFixture();
  await prisma.user.createMany({
    data: [...MEMBERS, OUTSIDER].map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 1,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 120,
      draftType: 'SNAKE',
    },
  });
  await prisma.league.create({
    data: { id: LEAGUE, name: P, inviteCode: 'INTSUM', ownerId: OWNER, settingsId: SETTINGS },
  });
  await prisma.leagueMember.createMany({
    data: MEMBERS.map((userId) => ({
      id: member(userId),
      leagueId: LEAGUE,
      userId,
      teamName: `Team ${userId}`,
      role: userId === OWNER ? 'OWNER' : 'MANAGER',
      socialStandardsAcceptedAt: new Date(),
    })),
  });
  seasonId = await activateLeagueSeason(prisma, LEAGUE);
  // The first read creates the season's default categories.
  await summary(OWNER);
});
afterAll(async () => {
  await removeFixture();
  await prisma.$disconnect();
});

describe('who may read it', () => {
  it('refuses anyone without an active membership of this league', async () => {
    const refused = { code: 'FORBIDDEN', status: 403 };
    await expect(summary(OUTSIDER)).rejects.toMatchObject(refused);
    await expect(getLeagueSocialSummary(`${P}-missing`, ANN)).rejects.toMatchObject(refused);
    await updateAnn({ isActive: false });
    await expect(summary()).rejects.toMatchObject(refused);
    for (const status of ['DECLINED', 'INACTIVE', 'REMOVED'] as const) {
      await updateAnn({ isActive: true, status });
      await expect(summary()).rejects.toMatchObject(refused);
    }
  });

  it('lets the owner and co-commissioners manage, and nobody else', async () => {
    await prisma.leagueMember.update({
      where: { id: member(BEN) },
      data: { isCoCommissioner: true },
    });
    expect((await summary(OWNER)).canManage).toBe(true);
    expect((await summary(BEN)).canManage).toBe(true);
    expect((await summary(CAL)).canManage).toBe(false);
  });
});

it('sets up a league with no active season, or a missing default category, then answers', async () => {
  await prisma.league.update({ where: { id: LEAGUE }, data: { activeSeasonId: null } });
  await prisma.leagueSeason.deleteMany({ where: { leagueId: LEAGUE } });
  const created = await summary();
  const league = await prisma.league.findUniqueOrThrow({ where: { id: LEAGUE } });
  expect(created.seasonId).toBe(league.activeSeasonId);
  expect(created.unread).toEqual({ chat: 0, conversations: 0, board: 0, activity: 0 });
  expect(created.latestSequence).toEqual({ chat: 0, board: 0, activity: 0 });

  await prisma.socialBoardCategory.deleteMany({
    where: { seasonId: created.seasonId, slug: 'rules' },
  });
  expect((await summary()).categories.map(({ key }) => key)).toEqual([
    'announcements',
    'general',
    'trades',
    'rules',
  ]);
});

it('leaves archived categories out', async () => {
  await prisma.socialBoardCategory.updateMany({
    where: { seasonId, slug: 'general' },
    data: { archivedAt: new Date() },
  });
  expect((await summary()).categories.map(({ key }) => key)).toEqual([
    'announcements',
    'trades',
    'rules',
  ]);
});

it('lists the other active members by team name, then id', async () => {
  const rename = (userId: string, data: Prisma.LeagueMemberUpdateInput) =>
    prisma.leagueMember.update({ where: { id: member(userId) }, data });
  await rename(OWNER, { teamName: 'Same' });
  await rename(BEN, { teamName: 'Same' });
  await rename(CAL, { teamName: 'Gone', status: 'REMOVED' });
  expect((await summary()).mentionableMembers).toEqual([
    { memberId: member(BEN), teamName: 'Same' },
    { memberId: member(OWNER), teamName: 'Same' },
  ]);
});

describe('mutes', () => {
  const mute = (data: Partial<Prisma.SocialMuteUncheckedCreateInput>) =>
    prisma.socialMute.create({
      data: { leagueId: LEAGUE, seasonId, mutedUserId: ANN, createdByUserId: OWNER, ...data },
    });

  it('reports a mute that is running, with its end when it has one', async () => {
    const expiresAt = hoursFromNow(2);
    const { id } = await mute({ startsAt: hoursFromNow(-2), expiresAt });
    expect(await summary()).toMatchObject({
      canPublish: false,
      standardsAccepted: true,
      mutedUntil: expiresAt.toISOString(),
    });
    await prisma.socialMute.update({ where: { id }, data: { expiresAt: null } });
    expect(await summary()).toMatchObject({ canPublish: false, mutedUntil: null });
  });

  it('ignores one that is over, not started or lifted', async () => {
    await mute({ startsAt: hoursFromNow(-5), expiresAt: hoursFromNow(-2) });
    await mute({ startsAt: hoursFromNow(2) });
    await mute({ startsAt: hoursFromNow(-2), revokedAt: new Date() });
    expect(await summary()).toMatchObject({ canPublish: true, mutedUntil: null });
  });
});

describe('counts', () => {
  it('counts new content after the read position, and reports the latest sequence of any event', async () => {
    const read = await addEvent('CHAT');
    await addEvent('CHAT', { actorUserId: null });
    await addEvent('CHAT', { actorUserId: ANN });
    const edit = await addEvent('CHAT', { eventType: 'social:moderation' });
    await addEvent('CHAT', { eventType: 'social:read-state' });
    const board = await addEvent('BOARD', { eventType: 'social:post' });
    const activity = await addEvent('ACTIVITY', { eventType: 'social:activity' });
    await prisma.socialReadState.create({
      data: {
        leagueId: LEAGUE,
        seasonId,
        userId: ANN,
        memberId: member(ANN),
        channel: 'CHAT',
        lastReadSequence: read,
      },
    });
    expect(await summary()).toMatchObject({
      unread: { chat: 1, conversations: 0, board: 1, activity: 1 },
      latestSequence: { chat: edit, board, activity },
    });
  });

  it('leaves out what a blocked coach wrote', async () => {
    await addEvent('CHAT');
    await addEvent('CHAT', { actorUserId: CAL });
    await seedDm();
    await prisma.socialBlock.create({ data: { blockerUserId: ANN, blockedUserId: BEN } });
    expect((await summary()).unread).toMatchObject({ chat: 1, conversations: 0 });
  });

  it('counts a DM apart from league chat, unless the coach left, muted or read it', async () => {
    const chat = await addEvent('CHAT');
    const sequence = await seedDm();
    expect(await summary()).toMatchObject({
      unread: { chat: 1, conversations: 1 },
      latestSequence: { chat },
    });
    // Three more DMs that add nothing, and one the coach is not in.
    await seedDm({ leftAt: new Date() });
    await seedDm({ mutedAt: new Date() });
    await seedDm({ lastReadSequence: sequence + 1000 });
    expect((await summary()).unread).toMatchObject({ chat: 1, conversations: 1 });
    expect((await summary(CAL)).unread).toMatchObject({ chat: 1, conversations: 0 });
  });

  it('shows no unread for a channel the coach switched off', async () => {
    await addEvent('CHAT');
    await seedDm();
    await addEvent('BOARD', { eventType: 'social:post' });
    await addEvent('ACTIVITY', { eventType: 'social:activity' });
    await updateAnn({
      notificationSettingsJson: { social: { chatInApp: false, systemActivityInApp: false } },
    });
    expect((await summary()).unread).toEqual({ chat: 0, conversations: 0, board: 1, activity: 0 });
  });
});
