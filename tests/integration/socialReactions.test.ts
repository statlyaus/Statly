/**
 * Emoji reactions on chat messages: who may react, what a page shows each reader, and what a reaction
 * sends live. Ann, Ben and Cal share a league; Ann and Ben have a DM that Cal is not in.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/server/leagues/social/socialPubSub', () => ({
  socialPubSub: { publish: vi.fn(), start: vi.fn() },
}));

import { prisma } from '@/lib/prisma';
import { blockCoach } from '@/server/leagues/social/socialBlockCommands';
import { createSocialMessage, deleteSocialMessage } from '@/server/leagues/social/socialCommands';
import { sendDirectMessage } from '@/server/leagues/social/socialConversationCommands';
import { listConversationMessages } from '@/server/leagues/social/socialConversationQueries';
import { flushSocialOutboxBatch } from '@/server/leagues/social/socialPublisher';
import { getLeagueSocialSummary, listSocialMessages } from '@/server/leagues/social/socialQueries';
import { setSocialMessageReaction } from '@/server/leagues/social/socialReactions';
import type { SocialReactionEmoji } from '@/types/social';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const P = 'int-social-react';
const LEAGUE = `${P}-league`;
const SETTINGS = `${P}-settings`;
const [ANN, BEN, CAL, OUTSIDER] = ['ann', 'ben', 'cal', 'outsider'].map((name) => `${P}-${name}`);
const MEMBERS = [ANN, BEN, CAL];
const member = (userId: string) => `${userId}-member`;
const coach = (userId: string) => ({ memberId: member(userId), teamName: `Team ${userId}` });

let seasonId = '';
let sequence = 0;
const key = () => `${P}-${(sequence += 1)}`;

async function removeFixture() {
  await prisma.socialBlock.deleteMany({ where: { blockerUserId: { in: MEMBERS } } });
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS],
    userIds: [...MEMBERS, OUTSIDER],
  });
}

const say = (userId: string) =>
  createSocialMessage(LEAGUE, userId, { content: 'hello', idempotencyKey: key() });
const react = (
  userId: string,
  messageId: string,
  emoji: SocialReactionEmoji = '🔥',
  reacted = true
) => setSocialMessageReaction(LEAGUE, userId, messageId, { emoji, reacted });
const reactionsSeenBy = async (userId: string) =>
  (await listSocialMessages(LEAGUE, userId, { limit: 10 })).items.at(-1)?.reactions;
const reactionEvents = () =>
  prisma.socialOutboxEvent.findMany({ where: { leagueId: LEAGUE, eventType: 'social:reaction' } });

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
    data: { id: LEAGUE, name: P, inviteCode: 'INTREACT', ownerId: ANN, settingsId: SETTINGS },
  });
  await prisma.leagueMember.createMany({
    data: MEMBERS.map((userId) => ({
      id: member(userId),
      leagueId: LEAGUE,
      userId,
      teamName: `Team ${userId}`,
      role: userId === ANN ? 'OWNER' : 'MANAGER',
      socialStandardsAcceptedAt: new Date(),
    })),
  });
  seasonId = await activateLeagueSeason(prisma, LEAGUE);
});
afterAll(async () => {
  await removeFixture();
  await prisma.$disconnect();
});

describe('reacting', () => {
  it('adds once, takes back once, and tells the league only when something changed', async () => {
    const { id } = await say(ANN);
    await Promise.all([react(BEN, id), react(BEN, id)]);
    await react(CAL, id);
    await react(CAL, id, '👍');
    expect(await reactionsSeenBy(ANN)).toEqual([
      { emoji: '👍', coaches: [coach(CAL)] },
      { emoji: '🔥', coaches: [coach(BEN), coach(CAL)] },
    ]);
    expect(await reactionEvents()).toHaveLength(3);

    await react(BEN, id, '🔥', false);
    await react(BEN, id, '🔥', false);
    expect(await reactionsSeenBy(ANN)).toContainEqual({ emoji: '🔥', coaches: [coach(CAL)] });
    expect(await reactionEvents()).toHaveLength(4);
  });

  it('is never unread, but moves the chat on so a polling screen reloads', async () => {
    const { id } = await say(ANN);
    const before = await getLeagueSocialSummary(LEAGUE, CAL);
    await react(BEN, id);
    const after = await getLeagueSocialSummary(LEAGUE, CAL);
    expect(after.unread).toEqual(before.unread);
    expect(after.latestSequence.chat).toBeGreaterThan(before.latestSequence.chat);
  });

  it('refuses outsiders, muted coaches, other emoji and removed messages', async () => {
    const { id } = await say(ANN);
    await expect(react(OUTSIDER, id)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(react(BEN, id, '🤡' as SocialReactionEmoji)).rejects.toMatchObject({
      code: 'VALIDATION',
    });
    await expect(react(BEN, 'missing')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await prisma.socialMute.create({
      data: { leagueId: LEAGUE, seasonId, mutedUserId: BEN, createdByUserId: ANN },
    });
    await expect(react(BEN, id)).rejects.toMatchObject({ code: 'MUTED' });

    await react(CAL, id);
    await deleteSocialMessage(LEAGUE, ANN, id);
    await expect(react(CAL, id)).rejects.toMatchObject({ code: 'CONFLICT' });
    expect(await reactionsSeenBy(CAL)).toEqual([]);
  });
});

it('keeps a DM’s reactions to its two coaches, and closes them with the DM on a block', async () => {
  const { conversationId, message } = await sendDirectMessage(LEAGUE, ANN, {
    memberId: member(BEN),
    content: 'offer',
    idempotencyKey: key(),
  });
  await react(BEN, message.id);
  const page = await listConversationMessages(LEAGUE, ANN, conversationId, { limit: 10 });
  expect(page.items[0].reactions).toEqual([{ emoji: '🔥', coaches: [coach(BEN)] }]);
  expect((await reactionEvents())[0].conversationId).toBe(conversationId);
  await expect(react(CAL, message.id)).rejects.toMatchObject({ code: 'NOT_FOUND' });

  await blockCoach(LEAGUE, ANN, { memberId: member(BEN) });
  await expect(react(BEN, message.id, '👍')).rejects.toMatchObject({ code: 'FORBIDDEN' });
});

it('hides a blocked coach’s reactions from the blocker, on a page and live', async () => {
  const { id } = await say(CAL);
  await blockCoach(LEAGUE, ANN, { memberId: member(BEN) });
  await react(BEN, id);
  await react(CAL, id);
  expect(await reactionsSeenBy(ANN)).toEqual([{ emoji: '🔥', coaches: [coach(CAL)] }]);
  expect(await reactionsSeenBy(CAL)).toEqual([{ emoji: '🔥', coaches: [coach(BEN), coach(CAL)] }]);

  const socket = (userId: string) => ({
    data: { userId },
    emit: vi.fn(),
    leave: vi.fn(),
  });
  const [ann, cal] = [socket(ANN), socket(CAL)];
  const io = { local: { in: () => ({ fetchSockets: async () => [ann, cal] }) } } as never;
  await flushSocialOutboxBatch(io, 200);
  const reactedBy = ({ emit }: typeof ann) =>
    emit.mock.calls
      .filter(([event]) => event === 'social:reaction')
      .map(([, envelope]) => envelope.payload.coach.memberId);
  expect(reactedBy(cal)).toEqual([member(BEN), member(CAL)]);
  expect(reactedBy(ann)).toEqual([member(CAL)]);
});
