/**
 * League notices on PostgreSQL: a board post, a reply and a league chat mention each write a notice
 * for the members whose switch is on, in the source's transaction; deleting the source removes its
 * notices; the unique indexes skip a second notice for the same source; and the CHECK keeps every
 * notice pointing at exactly one source.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: vi.fn() }));
vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: vi.fn(async (_leagueId: string, userId: string) => ({
    isMember: true,
    memberId: `${userId}-member`,
    canManage: userId === 'int-league-notices-ann',
  })),
}));

import { NextRequest } from 'next/server';

import { GET, PATCH, type GlobalNotificationList } from '@/app/api/notifications/route';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import {
  createSocialMessage,
  createSocialPost,
  createSocialReply,
  deleteSocialMessage,
  deleteSocialPost,
  deleteSocialReply,
  editSocialMessage,
  reportSocialContent,
} from '@/server/leagues/social/socialCommands';
import { listLeagueNotifications } from '@/server/leagues/social/socialNotifications';
import { getLeagueSocialSummary } from '@/server/leagues/social/socialQueries';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const LEAGUE = 'int-league-notices-league';
const SETTINGS = 'int-league-notices-settings';
const [ANN, BEN, CAL] = [
  'int-league-notices-ann',
  'int-league-notices-ben',
  'int-league-notices-cal',
];
const USERS = [ANN, BEN, CAL];
const member = (userId: string) => `${userId}-member`;

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS],
    userIds: USERS,
  });

let seasonId = '';
let sequence = 0;
const key = () => `int-league-notices-${(sequence += 1)}`;

async function seedLeague() {
  await removeFixture();
  await prisma.user.createMany({
    data: USERS.map((id) => ({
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
    data: {
      id: LEAGUE,
      name: 'Notices',
      inviteCode: 'INTNOTE',
      ownerId: ANN,
      settingsId: SETTINGS,
    },
  });
  await prisma.leagueMember.createMany({
    data: USERS.map((userId) => ({
      id: member(userId),
      leagueId: LEAGUE,
      userId,
      teamName: `${userId} team`,
      role: userId === ANN ? 'OWNER' : 'MANAGER',
      socialStandardsAcceptedAt: new Date(),
      // Ben follows every board post; Ann and Cal keep the defaults (board posts off, replies to
      // their posts and mentions on).
      ...(userId === BEN ? { notificationSettingsJson: { social: { boardPosts: true } } } : {}),
    })),
  });
  seasonId = await activateLeagueSeason(prisma, LEAGUE);
}

/** A general discussion by Ann, through the command, so its notices are written as in the app. */
async function annPost(title = 'Draft night plans') {
  const summary = await getLeagueSocialSummary(LEAGUE, ANN);
  const general = summary.categories.find((category) => category.key === 'general');
  if (!general) throw new Error('The general category is missing');
  return createSocialPost(LEAGUE, ANN, {
    categoryId: general.id,
    title,
    body: 'Who is in?',
    idempotencyKey: key(),
  });
}

const noticesFor = (userId: string) =>
  prisma.leagueNotification.findMany({
    where: { leagueId: LEAGUE, recipientMemberId: member(userId) },
    orderBy: { createdAt: 'asc' },
  });

/** The top-bar bell: every league's notices, for the signed-in user. */
async function topBarBell(userId: string): Promise<GlobalNotificationList> {
  vi.mocked(getAuthenticatedUserId).mockResolvedValue(userId);
  const response = await GET(new NextRequest('http://localhost/api/notifications'));
  return ((await response.json()) as { data: GlobalNotificationList }).data;
}

describe('league notifications', () => {
  beforeEach(seedLeague);
  afterAll(async () => {
    await removeFixture();
    await prisma.$disconnect();
  });

  it('tells an opted-in member about a board post, never the author, and only once', async () => {
    const post = await annPost();

    expect(await noticesFor(BEN)).toEqual([
      expect.objectContaining({ kind: 'BOARD_POST', postId: post.id, seasonId, readAt: null }),
    ]);
    expect(await noticesFor(ANN)).toEqual([]);
    expect(await noticesFor(CAL)).toEqual([]);

    const duplicate = {
      leagueId: LEAGUE,
      seasonId,
      recipientMemberId: member(BEN),
      kind: 'BOARD_POST' as const,
      postId: post.id,
    };
    await expect(
      prisma.leagueNotification.createMany({ data: [duplicate], skipDuplicates: true })
    ).resolves.toEqual({ count: 0 });
    await expect(prisma.leagueNotification.create({ data: duplicate })).rejects.toThrow();
    expect(await noticesFor(BEN)).toHaveLength(1);
  });

  it('names the leagues the coach is still in, for their notification switches', async () => {
    const mine = ({ leagues }: GlobalNotificationList) => leagues.map(({ id }) => id);
    expect(mine(await topBarBell(BEN))).toEqual([LEAGUE]);

    await prisma.leagueMember.update({ where: { id: member(BEN) }, data: { isActive: false } });
    expect(mine(await topBarBell(BEN))).toEqual([]);
  });

  it("tells the post's author about a reply", async () => {
    const post = await annPost();
    const reply = await createSocialReply(LEAGUE, BEN, post.id, {
      body: 'Count me in',
      idempotencyKey: key(),
    });

    expect(await noticesFor(ANN)).toEqual([
      expect.objectContaining({ kind: 'REPLY', replyId: reply.id, postId: null }),
    ]);
    expect((await topBarBell(ANN)).items).toEqual([
      expect.objectContaining({ kind: 'REPLY', actorTeamName: `${BEN} team` }),
    ]);
    // Ben's own reply does not tell Ben; his board post notice is the only one.
    expect((await noticesFor(BEN)).map((notice) => notice.kind)).toEqual(['BOARD_POST']);
  });

  it('tells a mentioned member about a league chat message, and an edit tells nobody', async () => {
    const message = await createSocialMessage(LEAGUE, BEN, {
      content: `<@nobody> to <@${member(CAL)}>, <@${member(BEN)}>`,
      idempotencyKey: key(),
    });

    // Unknown ids are plain text; the author can name themselves but is never told.
    expect(message.mentions).toEqual([
      { memberId: member(CAL), teamName: `${CAL} team` },
      { memberId: member(BEN), teamName: `${BEN} team` },
    ]);
    expect(await noticesFor(CAL)).toEqual([
      expect.objectContaining({ kind: 'MENTION', messageId: message.id, postId: null }),
    ]);
    expect(await noticesFor(BEN)).toEqual([]);

    const listed = await listLeagueNotifications(LEAGUE, CAL);
    expect(listed.unread).toBe(1);
    expect(listed.items).toEqual([
      expect.objectContaining({
        kind: 'MENTION',
        title: `@former member to @${CAL} team, @${BEN} team`,
        actorTeamName: `${BEN} team`,
        href: `/leagues/${LEAGUE}/social?view=chat&message=${message.id}`,
      }),
    ]);

    await editSocialMessage(LEAGUE, BEN, message.id, {
      content: `Over to you <@${member(CAL)}> and <@${member(ANN)}>`,
    });
    expect(await noticesFor(ANN)).toEqual([]);
    expect(await noticesFor(CAL)).toHaveLength(1);
  });

  it('removes the notices of a deleted post, reply or message', async () => {
    const post = await annPost();
    const reply = await createSocialReply(LEAGUE, BEN, post.id, {
      body: 'Count me in',
      idempotencyKey: key(),
    });
    const otherPost = await annPost('Trade ideas');
    const otherReply = await createSocialReply(LEAGUE, CAL, otherPost.id, {
      body: 'Maybe',
      idempotencyKey: key(),
    });
    const message = await createSocialMessage(LEAGUE, ANN, {
      content: `<@${member(CAL)}> look at this`,
      idempotencyKey: key(),
    });
    expect(await noticesFor(ANN)).toHaveLength(2);
    expect(await noticesFor(BEN)).toHaveLength(2);
    expect(await noticesFor(CAL)).toHaveLength(1);

    // A deleted reply takes its notice; a deleted post takes its own and its replies'.
    await deleteSocialReply(LEAGUE, CAL, otherReply.id);
    expect((await noticesFor(ANN)).map((notice) => notice.replyId)).toEqual([reply.id]);
    await deleteSocialPost(LEAGUE, ANN, post.id);
    expect(await noticesFor(ANN)).toEqual([]);
    expect((await noticesFor(BEN)).map((notice) => notice.postId)).toEqual([otherPost.id]);

    await deleteSocialMessage(LEAGUE, ANN, message.id);
    expect(await noticesFor(CAL)).toEqual([]);
  });

  it('shows mentions by team name in the top-bar bell', async () => {
    await createSocialMessage(LEAGUE, ANN, {
      content: `<@${member(BEN)}> beat <@gone>`,
      idempotencyKey: key(),
    });

    expect((await topBarBell(BEN)).items).toEqual([
      expect.objectContaining({
        kind: 'MENTION',
        title: `@${BEN} team beat @former member`,
        actorTeamName: `${ANN} team`,
      }),
    ]);
  });

  it('shows a manager the reports waiting for them in the top-bar bell, and nobody else', async () => {
    const theirs = await createSocialMessage(LEAGUE, BEN, {
      content: 'Reported words',
      idempotencyKey: key(),
    });
    await reportSocialContent(LEAGUE, CAL, {
      contentType: 'message',
      contentId: theirs.id,
      reason: 'other',
    });

    expect(await topBarBell(ANN)).toMatchObject({
      unread: 0,
      items: [],
      toReview: 1,
      reports: [
        {
          kind: 'REPORT',
          title: 'One report to review',
          leagueName: 'Notices',
          href: `/leagues/${LEAGUE}/social/reports`,
          read: false,
        },
      ],
    });
    expect(await topBarBell(CAL)).toMatchObject({ toReview: 0, reports: [] });

    // An author deleting their own words leaves the report open; a manager removing them answers it.
    await deleteSocialMessage(LEAGUE, ANN, theirs.id);
    expect(await topBarBell(ANN)).toMatchObject({ toReview: 0, reports: [] });
  });

  it("leaves an earlier season's notices out of the top-bar bell and its mark-read", async () => {
    await annPost('Last season');
    await activateLeagueSeason(prisma, LEAGUE, 2027);
    expect(await topBarBell(BEN)).toMatchObject({
      unread: 0,
      items: [],
      toReview: 0,
      reports: [],
    });

    await annPost('This season');
    expect(await topBarBell(BEN)).toMatchObject({ unread: 1, items: [{ title: 'This season' }] });

    const [lastSeason, thisSeason] = await noticesFor(BEN);
    const markRead = (body: unknown) =>
      PATCH(
        new NextRequest('http://localhost/api/notifications', {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
      );
    await markRead({ ids: [lastSeason.id] });
    await markRead({ all: true });
    const readAt = new Map((await noticesFor(BEN)).map((notice) => [notice.id, notice.readAt]));
    expect(readAt.get(lastSeason.id)).toBeNull();
    expect(readAt.get(thisSeason.id)).not.toBeNull();
  });

  it('refuses a notice with no source or with two', async () => {
    const post = await annPost();
    const reply = await createSocialReply(LEAGUE, BEN, post.id, {
      body: 'Count me in',
      idempotencyKey: key(),
    });
    const base = {
      leagueId: LEAGUE,
      seasonId,
      recipientMemberId: member(CAL),
      kind: 'BOARD_POST' as const,
    };

    await expect(prisma.leagueNotification.create({ data: base })).rejects.toThrow();
    await expect(
      prisma.leagueNotification.create({ data: { ...base, postId: post.id, replyId: reply.id } })
    ).rejects.toThrow();
    expect(await noticesFor(CAL)).toEqual([]);
  });
});
