/**
 * Blocking a coach. Ann blocks Ben: nothing Ben writes reaches Ann in any league, their DMs are
 * closed both ways without telling Ben why, Ben notices nothing else, and a commissioner still sees
 * everything in a report. Also what the same rules need: refused words, the copy of each report that
 * goes to Statly, and an account deletion that leaves no block or phone behind.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: vi.fn() }));
// Redis only carries events to other instances; this one delivers its own.
vi.mock('@/server/leagues/social/socialPubSub', () => ({
  socialPubSub: { publish: vi.fn(), start: vi.fn() },
}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { deleteUser: vi.fn() },
  firebaseAdminIsDisabled: () => true,
}));

import { NextRequest } from 'next/server';

import { DELETE } from '@/app/api/account/blocks/[blockId]/route';
import { GET } from '@/app/api/account/blocks/route';
import { POST } from '@/app/api/leagues/[id]/social/blocks/route';
import { prisma } from '@/lib/prisma';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import { updateLeagueMember } from '@/server/leagues/memberCommands';
import {
  blockCoach,
  listBlockedCoaches,
  unblockCoach,
} from '@/server/leagues/social/socialBlockCommands';
import {
  createSocialMessage,
  createSocialPost,
  createSocialReply,
  editSocialMessage,
  reportSocialContent,
} from '@/server/leagues/social/socialCommands';
import {
  sendConversationMessage,
  sendDirectMessage,
} from '@/server/leagues/social/socialConversationCommands';
import {
  listConversationMessages,
  listSocialConversations,
} from '@/server/leagues/social/socialConversationQueries';
import { listLeagueNotifications } from '@/server/leagues/social/socialNotifications';
import {
  getLeagueSocialSummary,
  getSocialPostThread,
  listSocialMessages,
  listSocialPosts,
} from '@/server/leagues/social/socialQueries';
import { flushSocialOutboxBatch } from '@/server/leagues/social/socialPublisher';
import { listOpenReportCases, resolveReportCase } from '@/server/leagues/social/socialReports';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const P = 'int-social-blocks';
const LEAGUE = `${P}-league`;
const OTHER_LEAGUE = `${P}-other-league`;
const BENS_LEAGUE = `${P}-bens-league`;
const LEAGUES = [LEAGUE, OTHER_LEAGUE, BENS_LEAGUE];
const [OWNER, ANN, BEN, CAL] = ['owner', 'ann', 'ben', 'cal'].map((name) => `${P}-${name}`);
const USERS = [OWNER, ANN, BEN, CAL];
const settingsOf = (leagueId: string) => `${leagueId}-settings`;
const member = (userId: string, leagueId = LEAGUE) => `${leagueId}-${userId}`;
const team = (userId: string, leagueId = LEAGUE) => `${userId} team in ${leagueId}`;
const REFUSED = { code: 'FORBIDDEN', message: 'You cannot message this coach.' };
/** A slur the filter refuses, kept out of plain sight as the filter itself does. */
const SLUR = [...'snttbg']
  .map((letter) => String.fromCharCode(((letter.charCodeAt(0) - 84) % 26) + 97))
  .join('');

let sequence = 0;
const key = () => `${P}-${(sequence += 1)}`;

async function removeFixture() {
  await prisma.socialBlock.deleteMany({ where: { blockerUserId: { in: USERS } } });
  await prisma.pushDevice.deleteMany({ where: { userId: { in: USERS } } });
  await deleteLeagueFixtures(prisma, {
    leagueIds: LEAGUES,
    playerIds: [],
    settingsIds: LEAGUES.map(settingsOf),
    userIds: USERS,
  });
}

async function seedLeague(id: string, inviteCode: string, ownerId: string, userIds: string[]) {
  await prisma.leagueSettings.create({
    data: {
      id: settingsOf(id),
      rosterSize: 1,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 120,
      draftType: 'SNAKE',
    },
  });
  await prisma.league.create({
    data: { id, name: id, inviteCode, ownerId, settingsId: settingsOf(id) },
  });
  await prisma.leagueMember.createMany({
    data: userIds.map((userId) => ({
      id: member(userId, id),
      leagueId: id,
      userId,
      teamName: team(userId, id),
      role: userId === ownerId ? 'OWNER' : 'MANAGER',
      socialStandardsAcceptedAt: new Date(),
    })),
  });
  await activateLeagueSeason(prisma, id);
}

const say = (userId: string, content: string, leagueId = LEAGUE) =>
  createSocialMessage(leagueId, userId, { content, idempotencyKey: key() });
const direct = (from: string, to: string, content = 'hello') =>
  sendDirectMessage(LEAGUE, from, { memberId: member(to), content, idempotencyKey: key() });
const block = (userId: string, blocked: string) =>
  blockCoach(LEAGUE, userId, { memberId: member(blocked) });
const chatSeenBy = async (userId: string, leagueId = LEAGUE) =>
  (await listSocialMessages(leagueId, userId, { limit: 50 })).items.map((item) => item.content);
const categoryId = async () =>
  (await getLeagueSocialSummary(LEAGUE, OWNER)).categories.find((item) => item.key === 'general')!
    .id;
const post = async (userId: string, title: string) =>
  createSocialPost(LEAGUE, userId, {
    categoryId: await categoryId(),
    title,
    body: 'Body',
    idempotencyKey: key(),
  });
const reply = (userId: string, postId: string, body: string) =>
  createSocialReply(LEAGUE, userId, postId, { body, idempotencyKey: key() });
const wantAllPosts = (userId: string) =>
  prisma.leagueMember.update({
    where: { id: member(userId) },
    data: { notificationSettingsJson: { social: { boardPosts: true } } },
  });

/** A group of Ann, Ben and Cal. No route makes one yet. */
async function seedGroup(): Promise<string> {
  const season = await prisma.leagueSeason.findFirstOrThrow({ where: { leagueId: LEAGUE } });
  const scope = { leagueId: LEAGUE, seasonId: season.id };
  const group = await prisma.socialConversation.create({ data: { ...scope, kind: 'GROUP' } });
  await prisma.socialConversationMember.createMany({
    data: [ANN, BEN, CAL].map((userId) => ({
      ...scope,
      conversationId: group.id,
      userId,
      memberId: member(userId),
    })),
  });
  return group.id;
}

beforeEach(async () => {
  await removeFixture();
  await prisma.user.createMany({
    data: USERS.map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: `${id} name`,
    })),
  });
  await seedLeague(LEAGUE, 'INTBLK1', OWNER, USERS);
  await seedLeague(OTHER_LEAGUE, 'INTBLK2', ANN, [ANN, BEN]);
  await seedLeague(BENS_LEAGUE, 'INTBLK3', BEN, [BEN]);
});
afterAll(async () => {
  await removeFixture();
  await prisma.$disconnect();
});

describe('what a blocker no longer sees', () => {
  it('hides the blocked coach in league chat, in every league, and only from the blocker', async () => {
    await say(BEN, 'before the block');
    await say(CAL, 'from Cal');
    await say(BEN, 'other league', OTHER_LEAGUE);
    await block(ANN, BEN);
    await say(BEN, 'after the block');

    expect(await chatSeenBy(ANN)).toEqual(['from Cal']);
    expect(await chatSeenBy(ANN, OTHER_LEAGUE)).toEqual([]);
    expect(await chatSeenBy(CAL)).toEqual(['before the block', 'from Cal', 'after the block']);
    // Ben is not told, and loses nothing Ann writes in the league.
    await say(ANN, 'from Ann');
    expect(await chatSeenBy(BEN)).toContain('from Ann');
  });

  it('leaves them out of unread counts and the chat preview', async () => {
    await say(CAL, 'from Cal');
    await block(ANN, BEN);
    await say(BEN, 'from Ben');
    const thread = await post(CAL, 'Cal’s post');
    await reply(BEN, thread.id, 'from Ben');

    const summary = await getLeagueSocialSummary(LEAGUE, ANN);
    expect(summary.unread).toMatchObject({ chat: 1, board: 1 });
    expect((await getLeagueSocialSummary(LEAGUE, OWNER)).unread).toMatchObject({
      chat: 2,
      board: 2,
    });
    const [league] = (await listSocialConversations(LEAGUE, ANN)).conversations;
    expect(league).toMatchObject({ unread: 1, lastMessage: { content: 'from Cal' } });
  });

  it('hides their posts and replies, and counts only the replies that show', async () => {
    const bens = await post(BEN, 'Ben’s post');
    const cals = await post(CAL, 'Cal’s post');
    await reply(BEN, cals.id, 'from Ben');
    await reply(OWNER, cals.id, 'from Owner');
    await block(ANN, BEN);

    const posts = await listSocialPosts(LEAGUE, ANN, { limit: 50 });
    expect(posts.items.map((item) => [item.title, item.replyCount])).toEqual([['Cal’s post', 1]]);
    const thread = await getSocialPostThread(LEAGUE, ANN, cals.id, { limit: 50 });
    expect(thread.post.replyCount).toBe(1);
    expect(thread.replies.items.map((item) => item.body)).toEqual(['from Owner']);
    await expect(getSocialPostThread(LEAGUE, ANN, bens.id, { limit: 50 })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    expect((await getSocialPostThread(LEAGUE, CAL, cals.id, { limit: 50 })).post.replyCount).toBe(
      2
    );
  });

  it('clears the notices they caused and writes no new ones', async () => {
    await wantAllPosts(ANN);
    await wantAllPosts(CAL);
    const anns = await post(ANN, 'Ann’s post');
    const cause = async () => {
      await say(BEN, `<@${member(ANN)}> <@${member(CAL)}> look`);
      await reply(BEN, anns.id, 'from Ben');
      await post(BEN, 'Ben’s post');
    };
    await cause();
    expect((await listLeagueNotifications(LEAGUE, ANN)).unread).toBe(3);

    await block(ANN, BEN);
    expect((await listLeagueNotifications(LEAGUE, ANN)).unread).toBe(0);
    await cause();
    expect(await listLeagueNotifications(LEAGUE, ANN)).toMatchObject({ unread: 0, items: [] });
    // Cal: Ann's post, then Ben's mention and post, twice.
    expect((await listLeagueNotifications(LEAGUE, CAL)).unread).toBe(5);
  });
});

describe('live events', () => {
  it('sends nothing the blocked coach writes to the blocker’s sockets', async () => {
    await block(ANN, BEN);
    const group = await seedGroup();
    const thread = await post(CAL, 'Cal’s post');
    await prisma.socialOutboxEvent.updateMany({
      where: { leagueId: LEAGUE },
      data: { status: 'PUBLISHED' },
    });
    const message = await say(BEN, 'chat words');
    await editSocialMessage(LEAGUE, BEN, message.id, { content: 'edited words' });
    await post(BEN, 'post words');
    await reply(BEN, thread.id, 'reply words');
    await sendConversationMessage(LEAGUE, BEN, group, {
      content: 'group words',
      idempotencyKey: key(),
    });
    await say(CAL, 'from Cal');

    const socket = (userId: string) => ({
      connected: true,
      data: { userId },
      rooms: new Set<string>(),
      emit: vi.fn(),
      leave: vi.fn(),
    });
    const [ann, cal] = [socket(ANN), socket(CAL)];
    const io = {
      local: { in: () => ({ fetchSockets: async () => [ann, cal] }) },
    } as never;
    await flushSocialOutboxBatch(io, 200);

    const seen = ({ emit }: typeof ann) => JSON.stringify(emit.mock.calls);
    for (const words of ['chat', 'edited', 'post', 'reply', 'group'].map((w) => `${w} words`)) {
      expect(seen(cal)).toContain(words);
      expect(seen(ann)).not.toContain(words);
    }
    expect(seen(ann)).toContain('from Cal');
  });
});

describe('direct messages', () => {
  it('refuses a new one and a later one both ways, in the same words', async () => {
    const { conversationId, message } = await direct(BEN, ANN, 'before');
    await block(ANN, BEN);

    const later = (userId: string) =>
      sendConversationMessage(LEAGUE, userId, conversationId, {
        content: 'later',
        idempotencyKey: key(),
      });
    await expect(direct(ANN, BEN)).rejects.toMatchObject(REFUSED);
    await expect(direct(BEN, ANN)).rejects.toMatchObject(REFUSED);
    await expect(later(ANN)).rejects.toMatchObject(REFUSED);
    await expect(later(BEN)).rejects.toMatchObject(REFUSED);
    await expect(
      editSocialMessage(LEAGUE, BEN, message.id, { content: 'edited' })
    ).rejects.toMatchObject(REFUSED);

    await block(CAL, BEN);
    await expect(direct(BEN, CAL)).rejects.toMatchObject(REFUSED);
    expect(await prisma.socialConversation.count({ where: { leagueId: LEAGUE, kind: 'DM' } })).toBe(
      1
    );
  });

  it('takes the DM off the blocker’s list and brings it back when they unblock', async () => {
    const { conversationId } = await direct(BEN, ANN, 'before');
    const dmsOf = async (userId: string) =>
      (await listSocialConversations(LEAGUE, userId)).conversations.filter(
        (item) => item.kind === 'dm'
      );
    const { id } = await block(ANN, BEN);

    expect(await dmsOf(ANN)).toEqual([]);
    expect(
      (await listConversationMessages(LEAGUE, ANN, conversationId, { limit: 50 })).items
    ).toEqual([]);
    expect((await getLeagueSocialSummary(LEAGUE, ANN)).unread.conversations).toBe(0);
    expect(await dmsOf(BEN)).toHaveLength(1);

    await unblockCoach(ANN, id);
    expect(await dmsOf(ANN)).toMatchObject([{ unread: 1, lastMessage: { content: 'before' } }]);
    await expect(direct(BEN, ANN, 'again')).resolves.toMatchObject({ conversationId });
  });

  it('hides a blocked coach’s messages in a group, and nobody else’s', async () => {
    const group = await seedGroup();
    await block(ANN, BEN);
    for (const userId of [BEN, CAL]) {
      await sendConversationMessage(LEAGUE, userId, group, {
        content: `from ${userId}`,
        idempotencyKey: key(),
      });
    }
    const seen = await listConversationMessages(LEAGUE, ANN, group, { limit: 50 });
    expect(seen.items.map((item) => item.content)).toEqual([`from ${CAL}`]);
    expect((await getLeagueSocialSummary(LEAGUE, ANN)).unread.conversations).toBe(1);
  });
});

describe('managing blocks', () => {
  it('blocks once however often it is asked, and refuses yourself and people outside the league', async () => {
    const first = await block(ANN, BEN);
    expect(await block(ANN, BEN)).toEqual(first);
    await expect(block(ANN, ANN)).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(blockCoach(OTHER_LEAGUE, ANN, { memberId: member(CAL) })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      blockCoach(OTHER_LEAGUE, CAL, { memberId: member(BEN, OTHER_LEAGUE) })
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
  });

  it('answers over HTTP, naming only teams in shared leagues, and lets only the blocker unblock', async () => {
    const as = (userId: string | null) =>
      vi.mocked(getAuthenticatedUserId).mockResolvedValue(userId);
    const url = `http://localhost/api/leagues/${LEAGUE}/social/blocks`;
    as(ANN);
    const created = await POST(
      new NextRequest(url, { method: 'POST', body: JSON.stringify({ memberId: member(BEN) }) }),
      { params: Promise.resolve({ id: LEAGUE }) }
    );
    expect(created.status).toBe(201);
    const { id } = ((await created.json()) as { data: { id: string } }).data;

    const listed = await GET(new NextRequest('http://localhost/api/account/blocks'));
    expect(listed.headers.get('Cache-Control')).toContain('no-store');
    expect(await listed.json()).toEqual({
      success: true,
      data: {
        blocks: [
          {
            id,
            displayName: `${BEN} name`,
            teamNames: expect.arrayContaining([team(BEN), team(BEN, OTHER_LEAGUE)]),
            blockedAt: expect.any(String),
          },
        ],
      },
    });
    expect((await listBlockedCoaches(ANN)).blocks[0].teamNames).toHaveLength(2);

    const unblock = () =>
      DELETE(new NextRequest(`http://localhost/api/account/blocks/${id}`, { method: 'DELETE' }), {
        params: Promise.resolve({ blockId: id }),
      });
    as(BEN);
    expect((await unblock()).status).toBe(404);
    as(null);
    expect((await unblock()).status).toBe(401);
    as(ANN);
    expect((await unblock()).status).toBe(200);
    expect(await listBlockedCoaches(ANN)).toEqual({ blocks: [] });
  });

  it('removes blocks both ways and phones when an account is deleted', async () => {
    await block(ANN, BEN);
    await block(BEN, CAL);
    await block(CAL, ANN);
    await prisma.pushDevice.create({ data: { userId: BEN, token: `${P}-token`, platform: 'ios' } });

    await deleteAccountForUser(BEN);

    expect(
      await prisma.socialBlock.findMany({
        where: { blockerUserId: { in: USERS } },
        select: { blockerUserId: true, blockedUserId: true },
      })
    ).toEqual([{ blockerUserId: CAL, blockedUserId: ANN }]);
    expect(await prisma.pushDevice.count({ where: { userId: BEN } })).toBe(0);
  });
});

describe('reports', () => {
  const emails = (userId: string) =>
    prisma.notificationDelivery.findMany({
      where: { userId, eventType: 'MODERATION_REPORT' },
      select: { channel: true, leagueId: true, status: true, textBody: true },
    });

  it('still shows a commissioner a report about a coach they have blocked', async () => {
    const message = await say(BEN, 'Rude');
    await block(OWNER, BEN);
    await reportSocialContent(LEAGUE, ANN, {
      contentType: 'message',
      contentId: message.id,
      reason: 'harassment',
    });
    expect((await listOpenReportCases(LEAGUE, OWNER)).cases).toMatchObject([
      { contentId: message.id, copies: [{ text: 'Rude' }] },
    ]);
  });

  it('queues one copy for Statly, with the reported words and not the rest of the DM', async () => {
    await direct(ANN, BEN, 'something private');
    const { message } = await direct(BEN, ANN, 'the rude part');
    const report = () =>
      reportSocialContent(LEAGUE, ANN, {
        contentType: 'message',
        contentId: message.id,
        reason: 'threats',
      });
    await report();
    await report();

    const [email, ...rest] = await emails(ANN);
    expect(rest).toEqual([]);
    expect(email).toMatchObject({ channel: 'EMAIL', leagueId: null, status: 'PENDING' });
    expect(email.textBody).toContain('A coach reported a private message');
    expect(email.textBody).toContain('the rude part');
    expect(email.textBody).toContain(BEN);
    expect(email.textBody).not.toContain('something private');
    expect(email.textBody).not.toContain(ANN);
  });

  it('takes a report about a coach, which a commissioner closes but cannot take down', async () => {
    const contentId = member(BEN);
    const target = { contentType: 'member', contentId } as const;
    await reportSocialContent(LEAGUE, ANN, { ...target, reason: 'hate', details: 'Team name' });
    await expect(
      reportSocialContent(LEAGUE, BEN, { ...target, reason: 'hate' })
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await updateLeagueMember({
      leagueId: LEAGUE,
      actorUserId: BEN,
      targetUserId: BEN,
      teamName: 'Clean name',
    });

    expect((await listOpenReportCases(LEAGUE, OWNER)).cases).toMatchObject([
      {
        ...target,
        place: 'coach',
        authorName: 'Clean name',
        state: 'edited',
        copies: [{ text: team(BEN) }],
      },
    ]);
    await expect(
      resolveReportCase(LEAGUE, OWNER, { ...target, action: 'remove' })
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      resolveReportCase(LEAGUE, OWNER, { ...target, action: 'dismiss' })
    ).resolves.toMatchObject({ closed: 1 });
    expect(await emails(ANN)).toHaveLength(1);
  });
});

describe('words Statly does not allow', () => {
  it('refuses them everywhere a coach writes to others, and in a team name', async () => {
    const message = await say(ANN, 'fine');
    const { conversationId } = await direct(ANN, CAL);
    const thread = await post(ANN, 'Fine');
    const suffix = 'It has a word Statly does not allow.';
    const bad = `you ${SLUR}`;
    const sent = { code: 'VALIDATION', message: `That message was not sent. ${suffix}` };

    await expect(say(ANN, bad)).rejects.toMatchObject(sent);
    await expect(direct(ANN, CAL, bad)).rejects.toMatchObject(sent);
    await expect(
      sendConversationMessage(LEAGUE, ANN, conversationId, { content: bad, idempotencyKey: key() })
    ).rejects.toMatchObject(sent);
    await expect(
      editSocialMessage(LEAGUE, ANN, message.id, { content: bad })
    ).rejects.toMatchObject({ message: `Your changes were not saved. ${suffix}` });
    await expect(post(ANN, bad)).rejects.toMatchObject({
      message: `That post was not published. ${suffix}`,
    });
    await expect(reply(ANN, thread.id, bad)).rejects.toMatchObject({
      message: `That reply was not sent. ${suffix}`,
    });
    await expect(
      updateLeagueMember({
        leagueId: LEAGUE,
        actorUserId: ANN,
        targetUserId: ANN,
        teamName: `The ${SLUR}s`,
      })
    ).resolves.toMatchObject({ ok: false, code: 'team-name-not-allowed' });
  });
});
