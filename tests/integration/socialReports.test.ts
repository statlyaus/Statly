/**
 * Commissioners review reported chat and board content. Membership is not mocked: who may see a
 * report is the point. A private message's report shows only its own reported text; a commissioner
 * never sees a report about themselves; and of two decisions made at once exactly one counts.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: vi.fn() }));

import { NextRequest } from 'next/server';

import { GET } from '@/app/api/leagues/[id]/social/reports/route';
import { POST as RESOLVE } from '@/app/api/leagues/[id]/social/reports/resolve/route';
import { logger } from '@/lib/logger';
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
import { sendDirectMessage } from '@/server/leagues/social/socialConversationCommands';
import {
  listLeagueNotifications,
  markLeagueNotificationsRead,
} from '@/server/leagues/social/socialNotifications';
import { getLeagueSocialSummary } from '@/server/leagues/social/socialQueries';
import { listOpenReportCases, resolveReportCase } from '@/server/leagues/social/socialReports';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

const P = 'int-social-reports';
const LEAGUE = `${P}-league`;
const OTHER_LEAGUE = `${P}-other-league`;
const [OWNER, CO, ANN, BEN, STRANGER] = ['owner', 'co', 'ann', 'ben', 'stranger'].map(
  (name) => `${P}-${name}`
);
const MEMBERS = [OWNER, CO, ANN, BEN];
const settingsOf = (leagueId: string) => `${leagueId}-settings`;
const member = (userId: string) => `${userId}-member`;
const team = (userId: string) => `${userId} team`;

const removeFixture = () =>
  deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE, OTHER_LEAGUE],
    playerIds: [],
    settingsIds: [LEAGUE, OTHER_LEAGUE].map(settingsOf),
    userIds: [...MEMBERS, STRANGER],
  });

let seasonId = '';
let sequence = 0;
const key = () => `${P}-${(sequence += 1)}`;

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
      id: member(userId),
      leagueId: id,
      userId,
      teamName: team(userId),
      role: userId === ownerId ? 'OWNER' : 'MANAGER',
      isCoCommissioner: userId === CO,
      socialStandardsAcceptedAt: new Date(),
    })),
  });
  return activateLeagueSeason(prisma, id);
}

async function seed() {
  await removeFixture();
  await prisma.user.createMany({
    data: [...MEMBERS, STRANGER].map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  seasonId = await seedLeague(LEAGUE, 'INTREP1', OWNER, MEMBERS);
  await seedLeague(OTHER_LEAGUE, 'INTREP2', STRANGER, [STRANGER]);
}

const say = (userId: string, content: string) =>
  createSocialMessage(LEAGUE, userId, { content, idempotencyKey: key() });

const report = (
  userId: string,
  contentId: string,
  contentType: 'message' | 'post' | 'reply' = 'message',
  reason = 'harassment'
) => reportSocialContent(LEAGUE, userId, { contentType, contentId, reason });

const openCases = async (userId = CO) => (await listOpenReportCases(LEAGUE, userId)).cases;
const resolve = (userId: string, contentId: string, action: 'remove' | 'dismiss') =>
  resolveReportCase(LEAGUE, userId, { contentType: 'message', contentId, action });
const reportStatuses = async (contentId: string) =>
  (
    await prisma.socialReport.findMany({
      where: { leagueId: LEAGUE, contentId },
      select: { status: true },
    })
  ).map((row) => row.status);

async function board() {
  const summary = await getLeagueSocialSummary(LEAGUE, ANN);
  const general = summary.categories.find((category) => category.key === 'general')!;
  const post = await createSocialPost(LEAGUE, ANN, {
    categoryId: general.id,
    title: 'Rude title',
    body: 'Rude body',
    idempotencyKey: key(),
  });
  const reply = await createSocialReply(LEAGUE, ANN, post.id, {
    body: 'Rude reply',
    idempotencyKey: key(),
  });
  return { post, reply };
}

describe('reviewing reports', () => {
  beforeEach(seed);
  afterAll(async () => {
    await removeFixture();
    await prisma.$disconnect();
  });

  it('shows a co-commissioner the case, and refuses a member and another league’s commissioner', async () => {
    const message = await say(ANN, `You are hopeless <@${member(BEN)}>`);
    await reportSocialContent(LEAGUE, BEN, {
      contentType: 'message',
      contentId: message.id,
      reason: 'harassment',
      details: 'Third time this week',
    });

    expect(await openCases()).toEqual([
      {
        contentType: 'message',
        contentId: message.id,
        place: 'league-chat',
        authorName: team(ANN),
        state: 'unchanged',
        copies: [{ text: `You are hopeless @${team(BEN)}` }],
        reports: [
          expect.objectContaining({
            reason: 'harassment',
            details: 'Third time this week',
            reporterName: team(BEN),
          }),
        ],
      },
    ]);
    for (const outsider of [BEN, STRANGER]) {
      await expect(listOpenReportCases(LEAGUE, outsider)).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
      await expect(resolve(outsider, message.id, 'remove')).rejects.toMatchObject({
        code: 'FORBIDDEN',
      });
    }
    // Nor through the league they do run.
    expect((await listOpenReportCases(OTHER_LEAGUE, STRANGER)).cases).toEqual([]);
    await expect(
      resolveReportCase(OTHER_LEAGUE, STRANGER, {
        contentType: 'message',
        contentId: message.id,
        action: 'remove',
      })
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await reportStatuses(message.id)).toEqual(['OPEN']);
  });

  it('answers over HTTP with a private, uncached list, and a 409 for a report already handled', async () => {
    const message = await say(ANN, 'Rude');
    await report(BEN, message.id);
    vi.mocked(getAuthenticatedUserId).mockResolvedValue(CO);
    const params = Promise.resolve({ id: LEAGUE });
    const url = `http://localhost/api/leagues/${LEAGUE}/social/reports`;

    const listed = await GET(new NextRequest(url), { params });
    expect(listed.status).toBe(200);
    expect(listed.headers.get('Cache-Control')).toBe('private, no-store');
    expect((await listed.json()).data.cases).toHaveLength(1);

    const dismiss = () =>
      RESOLVE(
        new NextRequest(`${url}/resolve`, {
          method: 'POST',
          body: JSON.stringify({
            contentType: 'message',
            contentId: message.id,
            action: 'dismiss',
          }),
        }),
        { params }
      );
    expect((await dismiss()).status).toBe(200);
    expect((await dismiss()).status).toBe(409);
  });

  it('shows a reported DM’s own text and nothing else of the conversation', async () => {
    const sent = await sendDirectMessage(LEAGUE, ANN, {
      memberId: member(BEN),
      content: 'Threat in private',
      idempotencyKey: key(),
    });
    await sendDirectMessage(LEAGUE, BEN, {
      memberId: member(ANN),
      content: 'Unreported answer',
      idempotencyKey: key(),
    });
    await report(BEN, sent.message.id, 'message', 'threats');

    const cases = await openCases();
    expect(cases).toMatchObject([
      { place: 'direct-message', authorName: team(ANN), copies: [{ text: 'Threat in private' }] },
    ]);
    const json = JSON.stringify(cases);
    expect(json).not.toContain(sent.conversationId);
    expect(json).not.toContain('conversationId');
    expect(json).not.toContain('Unreported answer');

    // Without a kept copy, only the one reported message is read.
    await prisma.$executeRaw`UPDATE "SocialReport" SET "retainedContentJson" = NULL WHERE "contentId" = ${sent.message.id}`;
    const fallback = await openCases();
    expect(fallback).toMatchObject([
      { state: 'unchanged', copies: [{ text: 'Threat in private' }] },
    ]);
    expect(JSON.stringify(fallback)).not.toContain('Unreported answer');

    // The commissioner is in neither end of the DM, and the open report lets them act.
    await resolve(CO, sent.message.id, 'remove');
    expect(await prisma.socialMessage.findUnique({ where: { id: sent.message.id } })).toMatchObject(
      { moderationStatus: 'REMOVED' }
    );
    // Only the DM's two coaches hear about it.
    expect(
      await prisma.socialOutboxEvent.findFirst({
        where: { aggregateId: sent.message.id, eventType: 'social:moderation' },
      })
    ).toMatchObject({ conversationId: sent.conversationId });
  });

  it('hides a report from the commissioner it is about', async () => {
    const message = await say(CO, 'Commissioner being rude');
    await report(ANN, message.id);

    expect(await openCases(CO)).toEqual([]);
    expect(await listLeagueNotifications(LEAGUE, CO)).toMatchObject({ unread: 0, items: [] });
    await expect(resolve(CO, message.id, 'dismiss')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    // The same refusal as for something nobody reported.
    const clean = await say(ANN, 'Fine');
    await expect(resolve(CO, clean.id, 'dismiss')).rejects.toMatchObject({
      code: 'NOT_FOUND',
      message: 'Report not found',
    });
    expect(await openCases(OWNER)).toHaveLength(1);
  });

  it('leaves a report about the only commissioner open, and logs it by id', async () => {
    await prisma.leagueMember.update({
      where: { id: member(CO) },
      data: { isCoCommissioner: false },
    });
    const message = await say(OWNER, 'Owner being rude');
    const { id } = await report(ANN, message.id);
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => undefined);

    expect(await openCases(OWNER)).toEqual([]);

    expect(warn).toHaveBeenCalledWith(expect.any(String), {
      leagueId: LEAGUE,
      seasonId,
      reportIds: [id],
    });
    expect(JSON.stringify(warn.mock.calls)).not.toContain('Owner being rude');
    warn.mockRestore();
    expect(await reportStatuses(message.id)).toEqual(['OPEN']);
  });

  it('makes one case of three reports and closes them together', async () => {
    const message = await say(ANN, 'Rude to everyone');
    await report(BEN, message.id, 'message', 'spam');
    await report(CO, message.id);
    await report(OWNER, message.id);

    const [only, ...rest] = await openCases();
    expect(rest).toEqual([]);
    expect(only.reports).toHaveLength(3);
    expect(only.copies).toHaveLength(1);

    // One of the reporters may act on it.
    expect(
      await resolveReportCase(LEAGUE, CO, {
        contentType: 'message',
        contentId: message.id,
        action: 'dismiss',
        note: 'Just banter',
      })
    ).toEqual({ contentType: 'message', contentId: message.id, closed: 3 });
    const closed = await prisma.socialReport.findMany({ where: { contentId: message.id } });
    expect(closed).toHaveLength(3);
    for (const row of closed) {
      expect(row).toMatchObject({
        status: 'DISMISSED',
        resolvedByUserId: CO,
        resolutionNotes: 'Just banter',
        resolvedAt: expect.any(Date),
      });
    }
    expect(await openCases()).toEqual([]);
    expect(await prisma.socialMessage.findUnique({ where: { id: message.id } })).toMatchObject({
      deletedAt: null,
    });
  });

  it('keeps the reported text after an edit, and each version when reports straddle one', async () => {
    const message = await say(ANN, 'First insult');
    await report(BEN, message.id);
    await editSocialMessage(LEAGUE, ANN, message.id, { content: 'Second insult' });
    expect(await openCases()).toMatchObject([
      { state: 'edited', copies: [{ text: 'First insult' }] },
    ]);

    await report(OWNER, message.id);
    expect(await openCases()).toMatchObject([
      { state: 'unchanged', copies: [{ text: 'First insult' }, { text: 'Second insult' }] },
    ]);
  });

  it('keeps the case open after the author deletes the message, with only closing left to do', async () => {
    const message = await say(ANN, 'Deleted insult');
    await report(BEN, message.id);
    await deleteSocialMessage(LEAGUE, ANN, message.id);

    expect(await openCases()).toMatchObject([
      { state: 'deleted-by-author', copies: [{ text: 'Deleted insult' }] },
    ]);
    await expect(resolve(CO, message.id, 'remove')).rejects.toMatchObject({ code: 'CONFLICT' });
    // The refused removal took its claim back with it.
    expect(await reportStatuses(message.id)).toEqual(['OPEN']);
    await resolve(CO, message.id, 'dismiss');
    expect(await reportStatuses(message.id)).toEqual(['DISMISSED']);
  });

  it('lets one of two decisions made at once through', async () => {
    const message = await say(ANN, 'Contested');
    await report(BEN, message.id);
    await report(CO, message.id);

    const results = await Promise.allSettled([
      resolve(OWNER, message.id, 'dismiss'),
      resolve(CO, message.id, 'remove'),
    ]);
    const refused = results.filter((result) => result.status === 'rejected');
    expect(refused).toHaveLength(1);
    expect(refused[0].reason).toMatchObject({ code: 'CONFLICT', status: 409 });

    const removed = results[1].status === 'fulfilled';
    const expected = removed ? 'REMOVED' : 'DISMISSED';
    expect(await reportStatuses(message.id)).toEqual([expected, expected]);
    const row = await prisma.socialMessage.findUniqueOrThrow({ where: { id: message.id } });
    expect(row.deletedAt !== null).toBe(removed);
  });

  it('never removes a DM message whose report was dismissed at the same moment', async () => {
    const sent = await sendDirectMessage(LEAGUE, ANN, {
      memberId: member(BEN),
      content: 'Private',
      idempotencyKey: key(),
    });
    await report(BEN, sent.message.id);

    // Removing it in place also needs the open report, so only one of these can win.
    const [dismissed, removed] = await Promise.allSettled([
      resolve(OWNER, sent.message.id, 'dismiss'),
      deleteSocialMessage(LEAGUE, CO, sent.message.id, 'Out of line'),
    ]);
    expect([dismissed.status, removed.status].sort()).toEqual(['fulfilled', 'rejected']);
    const won = removed.status === 'fulfilled';
    expect(await reportStatuses(sent.message.id)).toEqual([won ? 'REMOVED' : 'DISMISSED']);
    const row = await prisma.socialMessage.findUniqueOrThrow({ where: { id: sent.message.id } });
    expect(row.deletedAt !== null).toBe(won);
  });

  it('removes a reported post and reply through the report, with the record and the event', async () => {
    const { post, reply } = await board();
    await report(BEN, reply.id, 'reply', 'hate');
    await report(BEN, post.id, 'post', 'spam');
    expect(await openCases()).toMatchObject([
      { place: 'reply', copies: [{ text: 'Rude reply' }] },
      { place: 'post', copies: [{ title: 'Rude title', text: 'Rude body' }] },
    ]);

    for (const [contentType, contentId, reason] of [
      ['reply', reply.id, 'Reported: hate'],
      ['post', post.id, 'Reported: spam'],
    ]) {
      await resolveReportCase(LEAGUE, CO, { contentType, contentId, action: 'remove' });
      expect(
        await prisma.socialModerationRecord.findMany({ where: { leagueId: LEAGUE, contentId } })
      ).toMatchObject([{ action: 'REMOVE', actorUserId: CO, reason }]);
      expect(
        await prisma.socialOutboxEvent.count({
          where: { aggregateId: contentId, eventType: 'social:moderation' },
        })
      ).toBe(1);
    }
    expect(await openCases()).toEqual([]);
  });

  it('closes the open reports when a commissioner removes the content in place', async () => {
    const message = await say(ANN, 'Rude');
    const { post, reply } = await board();
    await report(BEN, message.id);
    await report(BEN, reply.id, 'reply');
    await report(BEN, post.id, 'post');

    await deleteSocialMessage(LEAGUE, CO, message.id, 'Out of line');
    await deleteSocialReply(LEAGUE, CO, reply.id, 'Out of line');
    await deleteSocialPost(LEAGUE, CO, post.id, 'Out of line');

    const rows = await prisma.socialReport.findMany({ where: { leagueId: LEAGUE } });
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      expect(row).toMatchObject({
        status: 'REMOVED',
        resolvedByUserId: CO,
        resolutionNotes: 'Out of line',
      });
    }
  });

  it('names a deleted reporter and author “Former member”', async () => {
    const message = await say(ANN, 'Rude');
    await report(BEN, message.id);
    // What account deletion leaves behind (server/account/deleteAccount).
    await prisma.leagueMember.updateMany({
      where: { id: { in: [member(ANN), member(BEN)] } },
      data: { isActive: false, status: 'REMOVED', teamName: 'Deleted team' },
    });

    expect(await openCases()).toMatchObject([
      { authorName: 'Former member', reports: [{ reporterName: 'Former member' }] },
    ]);
  });

  it('counts cases in the commissioners’ bell until they are handled', async () => {
    const [first, second] = [await say(ANN, 'One'), await say(ANN, 'Two')];
    await report(BEN, first.id);
    await report(OWNER, first.id);
    await report(BEN, second.id);

    const bell = await listLeagueNotifications(LEAGUE, CO);
    expect(bell).toMatchObject({
      unread: 2,
      toReview: 2,
      items: [
        {
          kind: 'REPORT',
          title: '2 reports to review',
          actorTeamName: null,
          href: `/leagues/${LEAGUE}/social/reports`,
          read: false,
        },
      ],
    });
    // Neither the reporter nor the reported coach is told.
    for (const userId of [ANN, BEN]) {
      expect(await listLeagueNotifications(LEAGUE, userId)).toEqual({
        unread: 0,
        toReview: 0,
        items: [],
      });
    }
    // Reading it changes nothing; only handling it does.
    expect(await markLeagueNotificationsRead(LEAGUE, CO, { all: true })).toEqual({ unread: 2 });
    await resolve(CO, first.id, 'dismiss');
    expect((await listLeagueNotifications(LEAGUE, CO)).items).toMatchObject([
      { title: 'One report to review' },
    ]);
    await resolve(OWNER, second.id, 'remove');
    expect(await listLeagueNotifications(LEAGUE, CO)).toMatchObject({ unread: 0, items: [] });
  });
});
