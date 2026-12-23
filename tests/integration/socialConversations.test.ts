/**
 * League chat stage 2: league chat runs on one LEAGUE conversation per season, and a DM's or group's
 * messages stay out of league chat, its unread count and its read position. Stage 3a: the by-id
 * message paths (edit, delete, report, restore) reach a DM only for its current members, and a
 * commissioner outside it only through an open report. No screen creates a DM yet, so the tests
 * insert one directly, as stage 3b will.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: vi.fn(async (_leagueId: string, userId: string) => ({
    isMember: true,
    memberId: `${userId}-member`,
    // Ann (the owner, in the DM) and Cal (outside it) are commissioners.
    canManage: userId === 'int-social-conv-ann' || userId === 'int-social-conv-cal',
  })),
}));

import { prisma } from '@/lib/prisma';
import {
  createSocialMessage,
  deleteSocialMessage,
  editSocialMessage,
  markSocialChannelRead,
  moderateSocialContent,
  reportSocialContent,
} from '@/server/leagues/social/socialCommands';
import { privateConversationAudience } from '@/server/leagues/social/socialConversations';
import { getLeagueSocialSummary, listSocialMessages } from '@/server/leagues/social/socialQueries';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const LEAGUE = 'int-social-conv-league';
const SETTINGS = 'int-social-conv-settings';
const [ANN, BEN, CAL] = ['int-social-conv-ann', 'int-social-conv-ben', 'int-social-conv-cal'];
const USERS = [ANN, BEN, CAL];

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS],
    userIds: USERS,
  });

let seasonId = '';
let sequence = 0;
const key = () => `int-social-conv-${(sequence += 1)}`;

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
      name: 'Conversations',
      inviteCode: 'INTCONV',
      ownerId: ANN,
      settingsId: SETTINGS,
    },
  });
  await prisma.leagueMember.createMany({
    data: USERS.map((userId) => ({
      id: `${userId}-member`,
      leagueId: LEAGUE,
      userId,
      teamName: userId,
      role: userId === ANN ? 'OWNER' : 'MANAGER',
      socialStandardsAcceptedAt: new Date(),
    })),
  });
  seasonId = await activateLeagueSeason(prisma, LEAGUE);
}

/** A DM between Ann and Ben, with one message from Ben, written as stage 3 will write it. */
async function seedAnnBenDm(options: { annMuted?: boolean } = {}) {
  const dm = await prisma.socialConversation.create({
    data: {
      leagueId: LEAGUE,
      seasonId,
      kind: 'DM',
      uniqueKey: `dm:${ANN}-member:${BEN}-member`,
      members: {
        create: [ANN, BEN].map((userId) => ({
          leagueId: LEAGUE,
          seasonId,
          userId,
          memberId: `${userId}-member`,
          mutedAt: userId === ANN && options.annMuted ? new Date() : null,
        })),
      },
    },
  });
  const message = await prisma.socialMessage.create({
    data: {
      leagueId: LEAGUE,
      seasonId,
      conversationId: dm.id,
      authorUserId: BEN,
      authorMemberId: `${BEN}-member`,
      content: 'Private offer',
    },
  });
  await prisma.socialOutboxEvent.create({
    data: {
      leagueId: LEAGUE,
      seasonId,
      conversationId: dm.id,
      channel: 'CHAT',
      actorUserId: BEN,
      eventType: 'social:message',
      aggregateType: 'message',
      aggregateId: message.id,
      payloadJson: {},
    },
  });
  return { dm, message };
}

describe('league chat conversations', () => {
  beforeEach(seedLeague);
  afterAll(async () => {
    await removeFixture();
    await prisma.$disconnect();
  });

  it('creates one league conversation per season and links messages and events to it', async () => {
    await Promise.all(
      USERS.map((userId) =>
        createSocialMessage(LEAGUE, userId, { content: `hi from ${userId}`, idempotencyKey: key() })
      )
    );

    const conversations = await prisma.socialConversation.findMany({ where: { seasonId } });
    expect(conversations).toEqual([
      expect.objectContaining({ kind: 'LEAGUE', uniqueKey: 'league' }),
    ]);
    const messages = await prisma.socialMessage.findMany({ where: { seasonId } });
    expect(messages.map((message) => message.conversationId)).toEqual(
      Array(3).fill(conversations[0].id)
    );
    const events = await prisma.socialOutboxEvent.findMany({ where: { seasonId } });
    expect(events.map((event) => event.conversationId)).toEqual(Array(3).fill(conversations[0].id));
  });

  it('keeps DM messages out of league chat, its unread count and its read position', async () => {
    await createSocialMessage(LEAGUE, BEN, { content: 'League hello', idempotencyKey: key() });
    await seedAnnBenDm();

    const page = await listSocialMessages(LEAGUE, CAL, { limit: 25 });
    expect(page.items.map((item) => item.content)).toEqual(['League hello']);

    // Cal is not in the DM: one unread, league chat's. Ann is: league chat's plus the DM's, apart.
    const league = await prisma.socialConversation.findFirstOrThrow({
      where: { seasonId, kind: 'LEAGUE' },
    });
    await expect(getLeagueSocialSummary(LEAGUE, CAL)).resolves.toMatchObject({
      leagueConversationId: league.id,
      unread: { chat: 1, conversations: 0 },
    });
    await expect(getLeagueSocialSummary(LEAGUE, ANN)).resolves.toMatchObject({
      leagueConversationId: league.id,
      unread: { chat: 1, conversations: 1 },
    });

    // Reading league chat moves to league chat's newest event, not the newer DM one, and leaves the
    // DM unread.
    const leagueEvent = await prisma.socialOutboxEvent.findFirstOrThrow({
      where: { seasonId, conversation: { is: { kind: 'LEAGUE' } } },
    });
    await expect(markSocialChannelRead(LEAGUE, ANN, { channel: 'chat' })).resolves.toEqual({
      channel: 'chat',
      sequence: leagueEvent.sequence,
    });
    await expect(getLeagueSocialSummary(LEAGUE, ANN)).resolves.toMatchObject({
      unread: { chat: 0, conversations: 1 },
      latestSequence: { chat: leagueEvent.sequence },
    });
  });

  it('leaves a muted DM out of the chat badge', async () => {
    await seedAnnBenDm({ annMuted: true });
    await expect(getLeagueSocialSummary(LEAGUE, ANN)).resolves.toMatchObject({
      unread: { chat: 0, conversations: 0 },
    });
  });

  it('delivers a DM event to its current members only, and league chat to everyone', async () => {
    const { dm } = await seedAnnBenDm();
    await expect(privateConversationAudience(prisma, dm.id)).resolves.toEqual(new Set([ANN, BEN]));

    await prisma.socialConversationMember.updateMany({
      where: { conversationId: dm.id, userId: BEN },
      data: { leftAt: new Date() },
    });
    await expect(privateConversationAudience(prisma, dm.id)).resolves.toEqual(new Set([ANN]));

    await createSocialMessage(LEAGUE, ANN, { content: 'League', idempotencyKey: key() });
    const league = await prisma.socialConversation.findFirstOrThrow({
      where: { seasonId, kind: 'LEAGUE' },
    });
    await expect(privateConversationAudience(prisma, league.id)).resolves.toBeNull();
    await expect(privateConversationAudience(prisma, null)).resolves.toBeNull();
    await expect(privateConversationAudience(prisma, 'no-such-conversation')).resolves.toEqual(
      new Set()
    );
  });

  it('keeps a copy of a reported message that survives a later edit', async () => {
    const message = await createSocialMessage(LEAGUE, BEN, {
      content: 'Something rude',
      idempotencyKey: key(),
    });
    const report = await reportSocialContent(LEAGUE, ANN, {
      contentType: 'message',
      contentId: message.id,
      reason: 'harassment',
    });
    await editSocialMessage(LEAGUE, BEN, message.id, { content: 'Something nice' });

    const stored = await prisma.socialReport.findUniqueOrThrow({ where: { id: report.id } });
    expect(stored.retainedContentJson).toEqual({ content: 'Something rude', giphyId: null });
    expect(stored.conversationId).toEqual(
      (await prisma.socialMessage.findUniqueOrThrow({ where: { id: message.id } })).conversationId
    );
  });

  it('reports no league conversation before the first league message, and never creates one', async () => {
    await seedAnnBenDm();
    await expect(getLeagueSocialSummary(LEAGUE, ANN)).resolves.toMatchObject({
      leagueConversationId: null,
    });
    await expect(
      prisma.socialConversation.count({ where: { seasonId, kind: 'LEAGUE' } })
    ).resolves.toBe(0);
  });

  it('lets a commissioner outside a DM remove its message only through an open report', async () => {
    const { message } = await seedAnnBenDm();

    await expect(deleteSocialMessage(LEAGUE, CAL, message.id, 'Looks bad')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      moderateSocialContent(LEAGUE, CAL, {
        action: 'remove',
        contentType: 'message',
        contentId: message.id,
        reason: 'Looks bad',
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    await reportSocialContent(LEAGUE, ANN, {
      contentType: 'message',
      contentId: message.id,
      reason: 'harassment',
    });
    await expect(
      moderateSocialContent(LEAGUE, CAL, {
        action: 'remove',
        contentType: 'message',
        contentId: message.id,
        reason: 'Reported harassment',
      })
    ).resolves.toMatchObject({ id: message.id, moderationStatus: 'removed' });
    await expect(
      prisma.socialMessage.findUniqueOrThrow({ where: { id: message.id } })
    ).resolves.toMatchObject({ moderationStatus: 'REMOVED' });
  });

  it('tells a coach in the DM why they cannot remove the other coach’s message', async () => {
    const { dm, message } = await seedAnnBenDm();
    const annMessage = await prisma.socialMessage.create({
      data: {
        leagueId: LEAGUE,
        seasonId,
        conversationId: dm.id,
        authorUserId: ANN,
        authorMemberId: `${ANN}-member`,
        content: 'Private answer',
      },
    });

    await expect(deleteSocialMessage(LEAGUE, ANN, message.id, 'Looks bad')).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'You can remove this message only after someone reports it',
    });
    await expect(deleteSocialMessage(LEAGUE, BEN, annMessage.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'You cannot remove this message',
    });
    await expect(
      prisma.socialMessage.count({ where: { conversationId: dm.id, deletedAt: null } })
    ).resolves.toBe(2);
  });

  it('refuses a report from outside a DM and keeps one open report per reporter', async () => {
    const { message } = await seedAnnBenDm();
    const input = { contentType: 'message', contentId: message.id, reason: 'spam' };

    await expect(reportSocialContent(LEAGUE, CAL, input)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });

    const first = await reportSocialContent(LEAGUE, ANN, input);
    const second = await reportSocialContent(LEAGUE, ANN, { ...input, reason: 'other' });
    expect(second.id).toBe(first.id);
    await expect(
      prisma.socialReport.count({ where: { contentType: 'message', contentId: message.id } })
    ).resolves.toBe(1);
  });

  it('refuses an outsider’s edit, and makes a DM read-only once the other coach leaves', async () => {
    const { message } = await seedAnnBenDm();

    await expect(
      editSocialMessage(LEAGUE, CAL, message.id, { content: 'Not mine' })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });

    await prisma.leagueMember.update({
      where: { id: `${ANN}-member` },
      data: { isActive: false },
    });
    await expect(
      editSocialMessage(LEAGUE, BEN, message.id, { content: 'Changed' })
    ).rejects.toMatchObject({ code: 'FORBIDDEN', message: 'This coach has left the league' });
    await expect(deleteSocialMessage(LEAGUE, BEN, message.id)).rejects.toMatchObject({
      code: 'FORBIDDEN',
      message: 'This coach has left the league',
    });
    await expect(
      prisma.socialMessage.findUniqueOrThrow({ where: { id: message.id } })
    ).resolves.toMatchObject({ content: 'Private offer', deletedAt: null });
  });

  it('does not restore a DM message through league moderation', async () => {
    const { message } = await seedAnnBenDm();
    await prisma.socialMessage.update({
      where: { id: message.id },
      data: { deletedAt: new Date(), moderationStatus: 'REMOVED' },
    });
    const restore = {
      action: 'restore',
      contentType: 'message',
      contentId: message.id,
      reason: 'Restore it',
    };

    // Not for a commissioner outside the DM, nor for one inside it.
    await expect(moderateSocialContent(LEAGUE, CAL, restore)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(moderateSocialContent(LEAGUE, ANN, restore)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(
      prisma.socialMessage.findUniqueOrThrow({ where: { id: message.id } })
    ).resolves.toMatchObject({ moderationStatus: 'REMOVED' });
  });

  it('shows a coach who has left the league as a former member', async () => {
    await createSocialMessage(LEAGUE, BEN, { content: 'Before I go', idempotencyKey: key() });
    await prisma.leagueMember.update({
      where: { id: `${BEN}-member` },
      data: { isActive: false },
    });

    const page = await listSocialMessages(LEAGUE, CAL, { limit: 25 });
    expect(page.items).toEqual([
      expect.objectContaining({
        content: 'Before I go',
        author: expect.objectContaining({ displayName: 'Former member' }),
      }),
    ]);
  });
});
