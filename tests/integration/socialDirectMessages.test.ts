/**
 * League chat stage 3b: direct messages between two coaches. The first message creates the DM (no
 * route creates an empty one), only its two coaches reach it, hiding drops it from the list until
 * either coach writes or opens it again, each coach reads from their own position, and every season
 * starts with none.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: vi.fn(async (_leagueId: string, userId: string) => ({
    isMember: true,
    memberId: `${userId}-member`,
    canManage: userId === 'int-social-dm-ann',
  })),
}));

import { prisma } from '@/lib/prisma';
import { requireLeagueSocialAccess } from '@/server/leagues/social/socialAccess';
import { createSocialMessage, deleteSocialMessage } from '@/server/leagues/social/socialCommands';
import {
  hideConversation,
  markConversationRead,
  openDirectConversation,
  reopenDirectConversation,
  sendConversationMessage,
  sendDirectMessage,
} from '@/server/leagues/social/socialConversationCommands';
import {
  listConversationMessages,
  listSocialConversations,
} from '@/server/leagues/social/socialConversationQueries';
import { privateConversationAudience } from '@/server/leagues/social/socialConversations';
import { getLeagueSocialSummary } from '@/server/leagues/social/socialQueries';
import type { SocialConversationSummary } from '@/types/social';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const LEAGUE = 'int-social-dm-league';
const OTHER_LEAGUE = 'int-social-dm-other-league';
const SETTINGS = 'int-social-dm-settings';
const OTHER_SETTINGS = 'int-social-dm-other-settings';
const [ANN, BEN, CAL] = ['int-social-dm-ann', 'int-social-dm-ben', 'int-social-dm-cal'];
const USERS = [ANN, BEN, CAL];
const member = (userId: string) => `${userId}-member`;

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE, OTHER_LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS, OTHER_SETTINGS],
    userIds: USERS,
  });

let seasonId = '';
let sequence = 0;
const key = () => `int-social-dm-${(sequence += 1)}`;

async function seedLeague() {
  await removeFixture();
  await prisma.user.createMany({
    data: USERS.map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: `${id} name`,
    })),
  });
  await prisma.leagueSettings.createMany({
    data: [SETTINGS, OTHER_SETTINGS].map((id) => ({
      id,
      rosterSize: 1,
      benchSize: 0,
      maxTeams: 4,
      pickSeconds: 120,
      draftType: 'SNAKE' as const,
    })),
  });
  await prisma.league.createMany({
    data: [
      { id: LEAGUE, name: 'DMs', inviteCode: 'INTDM1', ownerId: ANN, settingsId: SETTINGS },
      {
        id: OTHER_LEAGUE,
        name: 'Other',
        inviteCode: 'INTDM2',
        ownerId: ANN,
        settingsId: OTHER_SETTINGS,
      },
    ],
  });
  await prisma.leagueMember.createMany({
    data: USERS.map((userId) => ({
      id: member(userId),
      leagueId: LEAGUE,
      userId,
      teamName: `${userId} team`,
      role: userId === ANN ? 'OWNER' : 'MANAGER',
      socialStandardsAcceptedAt: new Date(),
    })),
  });
  // A coach of another league, who is nobody's DM target here.
  await prisma.leagueMember.create({
    data: {
      id: 'int-social-dm-elsewhere',
      leagueId: OTHER_LEAGUE,
      userId: CAL,
      teamName: 'Elsewhere',
      role: 'MANAGER',
    },
  });
  seasonId = await activateLeagueSeason(prisma, LEAGUE);
}

const send = (from: string, to: string, content = 'hello') =>
  sendDirectMessage(LEAGUE, from, { memberId: member(to), content, idempotencyKey: key() });

const dmsOf = async (userId: string) =>
  (await listSocialConversations(LEAGUE, userId)).conversations.filter(
    (conversation): conversation is Extract<SocialConversationSummary, { kind: 'dm' }> =>
      conversation.kind === 'dm'
  );

const memberRows = (conversationId: string) =>
  prisma.socialConversationMember.findMany({
    where: { conversationId },
    orderBy: { userId: 'asc' },
    select: { userId: true, leftAt: true, lastReadSequence: true },
  });

describe('direct messages', () => {
  beforeEach(seedLeague);
  afterAll(async () => {
    await removeFixture();
    await prisma.$disconnect();
  });

  it('creates the DM with its first message, between two active coaches only', async () => {
    await expect(prisma.socialConversation.count({ where: { seasonId } })).resolves.toBe(0);

    const { conversationId, message } = await send(ANN, BEN, 'First offer');

    const conversation = await prisma.socialConversation.findUniqueOrThrow({
      where: { id: conversationId },
    });
    expect(conversation).toMatchObject({
      leagueId: LEAGUE,
      seasonId,
      kind: 'DM',
      uniqueKey: `dm:${[member(ANN), member(BEN)].sort().join(':')}`,
    });
    expect((await memberRows(conversationId)).map((row) => row.userId)).toEqual([ANN, BEN]);
    expect(message).toMatchObject({ content: 'First offer', isOwn: true });
    await expect(
      prisma.socialMessage.findUniqueOrThrow({ where: { id: message.id } })
    ).resolves.toMatchObject({ conversationId });
    await expect(
      prisma.socialOutboxEvent.findFirstOrThrow({ where: { aggregateId: message.id } })
    ).resolves.toMatchObject({ conversationId, channel: 'CHAT', eventType: 'social:message' });
    await expect(privateConversationAudience(prisma, conversationId)).resolves.toEqual(
      new Set([ANN, BEN])
    );

    // Not to yourself, a coach of another league, or someone who is not a coach at all.
    await expect(send(ANN, ANN)).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(
      sendDirectMessage(LEAGUE, ANN, {
        memberId: 'int-social-dm-elsewhere',
        content: 'hi',
        idempotencyKey: key(),
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      sendDirectMessage(LEAGUE, ANN, { memberId: 'nobody', content: 'hi', idempotencyKey: key() })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(prisma.socialConversation.count({ where: { seasonId } })).resolves.toBe(1);
  });

  it('gives a coach outside the DM NOT_FOUND everywhere', async () => {
    const { conversationId } = await send(ANN, BEN);

    await expect(
      listConversationMessages(LEAGUE, CAL, conversationId, { limit: 10 })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      sendConversationMessage(LEAGUE, CAL, conversationId, {
        content: 'let me in',
        idempotencyKey: key(),
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(markConversationRead(LEAGUE, CAL, conversationId, {})).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(hideConversation(LEAGUE, CAL, conversationId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(dmsOf(CAL)).resolves.toEqual([]);
    await expect(prisma.socialMessage.count({ where: { conversationId } })).resolves.toBe(1);
  });

  it('creates one DM when both coaches open and send at the same time', async () => {
    const open = (userId: string, other: string) =>
      requireLeagueSocialAccess(LEAGUE, userId).then((access) =>
        prisma.$transaction((tx) => openDirectConversation(tx, access, member(other)))
      );

    const results = await Promise.all([
      send(ANN, BEN, 'from Ann'),
      send(BEN, ANN, 'from Ben'),
      open(ANN, BEN),
      open(BEN, ANN),
    ]);

    const ids = new Set([
      results[0].conversationId,
      results[1].conversationId,
      ...results.slice(2),
    ]);
    expect(ids.size).toBe(1);
    await expect(prisma.socialConversation.count({ where: { seasonId } })).resolves.toBe(1);
    const [conversationId] = [...ids];
    expect(await memberRows(String(conversationId))).toHaveLength(2);
    await expect(
      prisma.socialMessage.count({ where: { conversationId: String(conversationId) } })
    ).resolves.toBe(2);
  });

  it('pages a DM’s messages oldest first, like league chat', async () => {
    const { conversationId } = await send(ANN, BEN, 'one');
    for (const content of ['two', 'three']) {
      await sendConversationMessage(LEAGUE, BEN, conversationId, {
        content,
        idempotencyKey: key(),
      });
    }

    const latest = await listConversationMessages(LEAGUE, ANN, conversationId, { limit: 2 });
    expect(latest.items.map((item) => item.content)).toEqual(['two', 'three']);
    expect(latest.nextCursor).not.toBeNull();
    const earlier = await listConversationMessages(LEAGUE, ANN, conversationId, {
      limit: 2,
      cursor: latest.nextCursor,
    });
    expect(earlier.items.map((item) => item.content)).toEqual(['one']);
    expect(earlier.nextCursor).toBeNull();
  });

  it('refuses a send once the other coach leaves, and keeps the DM readable', async () => {
    const { conversationId } = await send(ANN, BEN, 'Before you go');
    await prisma.leagueMember.update({
      where: { id: member(BEN) },
      data: { isActive: false, status: 'REMOVED', leftAt: new Date() },
    });

    const leftLeague = { code: 'FORBIDDEN', message: 'This coach has left the league' };
    await expect(
      sendConversationMessage(LEAGUE, ANN, conversationId, {
        content: 'Hello?',
        idempotencyKey: key(),
      })
    ).rejects.toMatchObject(leftLeague);
    await expect(send(ANN, BEN, 'Hello?')).rejects.toMatchObject(leftLeague);

    const page = await listConversationMessages(LEAGUE, ANN, conversationId, { limit: 10 });
    expect(page.items.map((item) => item.content)).toEqual(['Before you go']);
    await expect(dmsOf(ANN)).resolves.toEqual([
      expect.objectContaining({
        id: conversationId,
        isFormerMember: true,
        otherCoach: expect.objectContaining({ displayName: 'Former member' }),
      }),
    ]);
    await expect(markConversationRead(LEAGUE, ANN, conversationId, {})).resolves.toMatchObject({
      conversationId,
    });
  });

  it('keeps the same DM when a coach rejoins on their old member row', async () => {
    const { conversationId } = await send(ANN, BEN, 'Before you go');
    await prisma.leagueMember.update({
      where: { id: member(BEN) },
      data: { isActive: false, status: 'REMOVED', leftAt: new Date() },
    });
    await expect(send(ANN, BEN)).rejects.toMatchObject({ code: 'FORBIDDEN' });

    // Rejoining reuses the member row (memberCommands), so the DM key and its history are the same.
    await prisma.leagueMember.update({
      where: { id: member(BEN) },
      data: { isActive: true, status: 'ACTIVE', leftAt: null },
    });
    const again = await send(ANN, BEN, 'Welcome back');
    expect(again.conversationId).toBe(conversationId);
    const page = await listConversationMessages(LEAGUE, BEN, conversationId, { limit: 10 });
    expect(page.items.map((item) => item.content)).toEqual(['Before you go', 'Welcome back']);
    await expect(dmsOf(ANN)).resolves.toEqual([
      expect.objectContaining({ id: conversationId, isFormerMember: false }),
    ]);
  });

  it('hides a DM until either coach writes or opens it again', async () => {
    const { conversationId } = await send(ANN, BEN);
    const ann = await requireLeagueSocialAccess(LEAGUE, ANN);

    await expect(hideConversation(LEAGUE, ANN, conversationId)).resolves.toEqual({
      conversationId,
      hidden: true,
    });
    // Hiding twice is not an error.
    await expect(hideConversation(LEAGUE, ANN, conversationId)).resolves.toEqual({
      conversationId,
      hidden: true,
    });
    await expect(dmsOf(ANN)).resolves.toEqual([]);
    await expect(
      listConversationMessages(LEAGUE, ANN, conversationId, { limit: 10 })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(privateConversationAudience(prisma, conversationId)).resolves.toEqual(
      new Set([BEN])
    );

    // Ben writes: it is back for both.
    await sendConversationMessage(LEAGUE, BEN, conversationId, {
      content: 'Still there?',
      idempotencyKey: key(),
    });
    expect((await memberRows(conversationId)).map((row) => row.leftAt)).toEqual([null, null]);
    await expect(dmsOf(ANN)).resolves.toHaveLength(1);

    // Ann opens it again herself.
    await hideConversation(LEAGUE, ANN, conversationId);
    await hideConversation(LEAGUE, BEN, conversationId);
    await prisma.$transaction((tx) => openDirectConversation(tx, ann, member(BEN)));
    expect((await memberRows(conversationId)).map((row) => row.leftAt)).toEqual([null, null]);

    // Ann writes to Ben from the member list: the same DM comes back for both.
    await hideConversation(LEAGUE, ANN, conversationId);
    await hideConversation(LEAGUE, BEN, conversationId);
    await expect(send(ANN, BEN)).resolves.toMatchObject({ conversationId });
    expect((await memberRows(conversationId)).map((row) => row.leftAt)).toEqual([null, null]);
  });

  it('reopens a hidden DM by member id, history and all, for both coaches', async () => {
    const { conversationId } = await send(ANN, BEN, 'Earlier offer');
    await hideConversation(LEAGUE, ANN, conversationId);
    await hideConversation(LEAGUE, BEN, conversationId);

    await expect(reopenDirectConversation(LEAGUE, ANN, { memberId: member(BEN) })).resolves.toEqual(
      { conversationId }
    );
    expect((await memberRows(conversationId)).map((row) => row.leftAt)).toEqual([null, null]);
    const page = await listConversationMessages(LEAGUE, ANN, conversationId, { limit: 10 });
    expect(page.items.map((item) => item.content)).toEqual(['Earlier offer']);
    await expect(dmsOf(BEN)).resolves.toHaveLength(1);
    await expect(prisma.socialMessage.count({ where: { conversationId } })).resolves.toBe(1);

    // Opening a DM that is not hidden is the same answer.
    await expect(reopenDirectConversation(LEAGUE, BEN, { memberId: member(ANN) })).resolves.toEqual(
      { conversationId }
    );
  });

  it('opens nothing when there is no DM yet, and refuses yourself or a stranger', async () => {
    await expect(reopenDirectConversation(LEAGUE, ANN, { memberId: member(BEN) })).resolves.toEqual(
      { conversationId: null }
    );
    await expect(prisma.socialConversation.count({ where: { seasonId } })).resolves.toBe(0);
    await expect(prisma.socialConversationMember.count({ where: { seasonId } })).resolves.toBe(0);

    await expect(
      reopenDirectConversation(LEAGUE, ANN, { memberId: member(ANN) })
    ).rejects.toMatchObject({ code: 'VALIDATION' });
    for (const memberId of ['int-social-dm-elsewhere', 'nobody']) {
      await expect(reopenDirectConversation(LEAGUE, ANN, { memberId })).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }
    await expect(reopenDirectConversation(LEAGUE, ANN, {})).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('reopens a DM with a coach who has left, read-only, but opens none with one never messaged', async () => {
    const { conversationId } = await send(ANN, BEN, 'Before you go');
    await hideConversation(LEAGUE, ANN, conversationId);
    await prisma.leagueMember.updateMany({
      where: { id: { in: [member(BEN), member(CAL)] } },
      data: { isActive: false, status: 'REMOVED', leftAt: new Date() },
    });

    await expect(reopenDirectConversation(LEAGUE, ANN, { memberId: member(BEN) })).resolves.toEqual(
      { conversationId }
    );
    const page = await listConversationMessages(LEAGUE, ANN, conversationId, { limit: 10 });
    expect(page.items.map((item) => item.content)).toEqual(['Before you go']);
    await expect(
      sendConversationMessage(LEAGUE, ANN, conversationId, { content: 'Hi', idempotencyKey: key() })
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'This coach has left the league' });

    await expect(reopenDirectConversation(LEAGUE, ANN, { memberId: member(CAL) })).resolves.toEqual(
      { conversationId: null }
    );
    await expect(prisma.socialConversation.count({ where: { seasonId } })).resolves.toBe(1);
  });

  it('lists league chat first, reached by its id like a DM, and never hidden', async () => {
    // Before its first message league chat has no conversation, and the list does not create one.
    await expect(listSocialConversations(LEAGUE, ANN)).resolves.toMatchObject({
      conversations: [{ kind: 'league', id: null, lastMessage: null, unread: 0 }],
    });
    await expect(prisma.socialConversation.count({ where: { seasonId } })).resolves.toBe(0);

    await createSocialMessage(LEAGUE, BEN, { content: 'League hello', idempotencyKey: key() });
    await send(ANN, BEN, 'Private');
    const [league, dm] = (await listSocialConversations(LEAGUE, CAL)).conversations;
    expect(dm).toBeUndefined();
    expect(league).toMatchObject({
      kind: 'league',
      unread: 1,
      lastMessage: expect.objectContaining({ content: 'League hello' }),
    });
    const leagueId = String(league.id);

    const sent = await sendConversationMessage(LEAGUE, CAL, leagueId, {
      content: 'Reply',
      idempotencyKey: key(),
    });
    expect(sent.conversationId).toBe(leagueId);
    const page = await listConversationMessages(LEAGUE, CAL, leagueId, { limit: 10 });
    expect(page.items.map((item) => item.content)).toEqual(['League hello', 'Reply']);
    await markConversationRead(LEAGUE, CAL, leagueId, {});
    await expect(getLeagueSocialSummary(LEAGUE, CAL)).resolves.toMatchObject({
      unread: { chat: 0 },
    });
    await expect(hideConversation(LEAGUE, CAL, leagueId)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
  });

  it('counts unread per DM from each coach’s own read position', async () => {
    const annBen = (await send(ANN, BEN, 'one')).conversationId;
    await sendConversationMessage(LEAGUE, ANN, annBen, { content: 'two', idempotencyKey: key() });
    const calBen = (await send(CAL, BEN, 'from Cal')).conversationId;

    const unreadOf = async (userId: string) =>
      Object.fromEntries((await dmsOf(userId)).map((dm) => [dm.id, dm.unread]));
    await expect(unreadOf(BEN)).resolves.toEqual({ [annBen]: 2, [calBen]: 1 });
    await expect(unreadOf(ANN)).resolves.toEqual({ [annBen]: 0 });
    await expect(getLeagueSocialSummary(LEAGUE, BEN)).resolves.toMatchObject({
      unread: { chat: 0, conversations: 3 },
    });

    const before = (await dmsOf(BEN)).find((dm) => dm.id === annBen);
    await markConversationRead(LEAGUE, BEN, annBen, {});
    await expect(unreadOf(BEN)).resolves.toEqual({ [annBen]: 0, [calBen]: 1 });
    await expect(getLeagueSocialSummary(LEAGUE, BEN)).resolves.toMatchObject({
      unread: { conversations: 1 },
    });

    // The read receipt is not a change to the conversation: the polling marker stays put.
    const after = (await dmsOf(BEN)).find((dm) => dm.id === annBen);
    expect(after?.latestSequence).toBe(before?.latestSequence);
    expect(after?.lastMessage).toMatchObject({ content: 'two' });
    expect(after?.otherCoach).toMatchObject({
      displayName: `${ANN} name`,
      teamName: `${ANN} team`,
      memberId: member(ANN),
    });

    // Removing the newest message moves the marker and hides its text from the preview.
    const removed = after?.lastMessage?.id ?? '';
    await deleteSocialMessage(LEAGUE, ANN, removed);
    const changed = (await dmsOf(BEN)).find((dm) => dm.id === annBen);
    expect(changed?.latestSequence).toBeGreaterThan(after?.latestSequence ?? 0);
    expect(changed?.lastMessage).toMatchObject({
      id: removed,
      content: 'Message removed',
      moderationStatus: 'removed',
    });
    const list = await listSocialConversations(LEAGUE, BEN);
    expect(list.latestSequence).toBe(
      Math.max(...list.conversations.map((conversation) => conversation.latestSequence))
    );
  });

  it('never moves a read position backwards, and tells only the reader', async () => {
    const { conversationId, message } = await send(ANN, BEN, 'one');
    await sendConversationMessage(LEAGUE, ANN, conversationId, {
      content: 'two',
      idempotencyKey: key(),
    });
    const first = await prisma.socialOutboxEvent.findFirstOrThrow({
      where: { aggregateId: message.id, eventType: 'social:message' },
    });

    const latest = await markConversationRead(LEAGUE, BEN, conversationId, {});
    expect(latest.sequence).toBeGreaterThan(first.sequence);
    await expect(
      markConversationRead(LEAGUE, BEN, conversationId, { sequence: first.sequence })
    ).resolves.toEqual({ conversationId, sequence: latest.sequence });
    await expect(memberRows(conversationId)).resolves.toEqual([
      expect.objectContaining({ userId: ANN, lastReadSequence: 0 }),
      expect.objectContaining({ userId: BEN, lastReadSequence: latest.sequence }),
    ]);

    // A sequence from another conversation is not a read position here.
    const other = await send(CAL, BEN, 'from Cal');
    const otherEvent = await prisma.socialOutboxEvent.findFirstOrThrow({
      where: { aggregateId: other.message.id },
    });
    await expect(
      markConversationRead(LEAGUE, BEN, conversationId, { sequence: otherEvent.sequence })
    ).rejects.toMatchObject({ code: 'VALIDATION' });

    const receipt = await prisma.socialOutboxEvent.findFirstOrThrow({
      where: { conversationId, eventType: 'social:read-state' },
      orderBy: { sequence: 'desc' },
    });
    expect(receipt).toMatchObject({ channel: 'CHAT', actorUserId: BEN });
    expect(receipt.payloadJson).toEqual({
      userId: BEN,
      conversationId,
      sequence: latest.sequence,
    });
  });

  it('scopes an idempotency key to its conversation', async () => {
    const reused = 'int-social-dm-shared-key';
    const toBen = await sendDirectMessage(LEAGUE, ANN, {
      memberId: member(BEN),
      content: 'same words',
      idempotencyKey: reused,
    });
    const toCal = await sendDirectMessage(LEAGUE, ANN, {
      memberId: member(CAL),
      content: 'same words',
      idempotencyKey: reused,
    });
    expect(toCal.conversationId).not.toBe(toBen.conversationId);
    expect(toCal.message.id).not.toBe(toBen.message.id);

    // A retry, by member or by conversation, returns the first result.
    await expect(
      sendDirectMessage(LEAGUE, ANN, {
        memberId: member(BEN),
        content: 'same words',
        idempotencyKey: reused,
      })
    ).resolves.toEqual(toBen);
    await expect(
      sendConversationMessage(LEAGUE, ANN, toBen.conversationId, {
        content: 'same words',
        idempotencyKey: reused,
      })
    ).resolves.toEqual(toBen);
    await expect(
      sendConversationMessage(LEAGUE, ANN, toBen.conversationId, {
        content: 'other words',
        idempotencyKey: reused,
      })
    ).rejects.toMatchObject({ code: 'CONFLICT' });
    await expect(
      prisma.socialMessage.count({ where: { leagueId: LEAGUE, authorUserId: ANN } })
    ).resolves.toBe(2);
  });

  it('starts a new season with no DMs', async () => {
    const old = await send(ANN, BEN, 'last season');
    const nextSeasonId = await activateLeagueSeason(prisma, LEAGUE, 2027);
    expect(nextSeasonId).not.toBe(seasonId);

    await expect(dmsOf(ANN)).resolves.toEqual([]);
    await expect(reopenDirectConversation(LEAGUE, ANN, { memberId: member(BEN) })).resolves.toEqual(
      { conversationId: null }
    );
    await expect(
      listConversationMessages(LEAGUE, ANN, old.conversationId, { limit: 10 })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(
      sendConversationMessage(LEAGUE, ANN, old.conversationId, {
        content: 'still here?',
        idempotencyKey: key(),
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    const fresh = await send(ANN, BEN, 'this season');
    expect(fresh.conversationId).not.toBe(old.conversationId);
    await expect(
      prisma.socialConversation.findUniqueOrThrow({ where: { id: fresh.conversationId } })
    ).resolves.toMatchObject({ seasonId: nextSeasonId });
  });
});
