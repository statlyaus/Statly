/**
 * Phone notifications on PostgreSQL: rows are written with the event they report, one run at a time
 * can claim a row, and Expo's answers end up on the row and the phone. Expo itself is faked.
 */
import { DraftDirection, DraftStatus } from '@prisma/client';
import { afterEach, afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: vi.fn() }));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: {},
  adminDb: {},
  firebaseAdminIsDisabled: () => true,
}));
vi.mock('@/server/waivers/waiverActivity', () => ({ publishWaiverOutcome: vi.fn() }));

import { prisma } from '@/lib/prisma';
import {
  createSocialMessage,
  createSocialPost,
  createSocialReply,
} from '@/server/leagues/social/socialCommands';
import {
  sendConversationMessage,
  sendDirectMessage,
} from '@/server/leagues/social/socialConversationCommands';
import { getLeagueSocialSummary } from '@/server/leagues/social/socialQueries';
import { notifyTradeProposal } from '@/server/notifications/fantasyEmailEvents';
import { DraftApplicationService } from '@/server/draft/services/DraftApplicationService';
import {
  MAX_PUSH_DEVICES_PER_USER,
  registerPushDevice,
  removePushDevice,
} from '@/server/notifications/pushDevices';
import {
  checkPushReceipts,
  dispatchPendingPushNotifications,
  sendPushesNow,
} from '@/server/notifications/pushDispatcher';
import { enqueuePush, onTheClockPushKey, type PushNotice } from '@/server/notifications/pushOutbox';
import { RosterProjectionService } from '@/server/rosters/RosterProjectionService';
import {
  PrismaWaiverClaimStore,
  WaiverProcessingService,
} from '@/server/waivers/WaiverProcessingService';

import { pushTarget } from '../../mobile/src/push/pushModel';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';
import { topBarBell } from './helpers/topBarBell';

const ID = 'int-push';
const LEAGUE = `${ID}-league`;
const SETTINGS = `${ID}-settings`;
const DRAFT = `${ID}-draft`;
const [ANN, BEN] = [`${ID}-ann`, `${ID}-ben`];
const USERS = [ANN, BEN];
const EXTRA_USERS = [`${ID}-cal`, `${ID}-dee`];
const PLAYERS = [1, 2, 3, 4].map((number) => `${ID}-player-${number}`);
const member = (userId: string) => `${userId}-member`;
const token = (name: string) => `ExponentPushToken[${ID}-${name}]`;

interface SentMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  ttl: number;
  collapseId: string;
}

/** Stands in for Expo: `answer` gives the ticket for each message, `ok` unless a test says not. */
function fakeExpo(answer: (message: SentMessage) => object = () => ({ status: 'ok' })) {
  const requests: SentMessage[][] = [];
  let ticket = 0;
  const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
    const messages = JSON.parse(String(init?.body)) as SentMessage[];
    requests.push(messages);
    return Response.json({
      data: messages.map((message) => ({ id: `ticket-${(ticket += 1)}`, ...answer(message) })),
    });
  });
  return { requests, sent: () => requests.flat(), fetchImpl: fetchImpl as typeof fetch };
}

/** Every push the code under test sends by itself goes to this Expo. */
const defaultExpo = fakeExpo();
vi.stubGlobal('fetch', defaultExpo.fetchImpl);

const rows = () =>
  prisma.notificationDelivery.findMany({
    where: { userId: { in: USERS } },
    orderBy: [{ createdAt: 'asc' }, { userId: 'asc' }],
  });

const queue = (notice: Partial<PushNotice> = {}) =>
  enqueuePush(prisma, {
    leagueId: LEAGUE,
    userIds: USERS,
    eventKey: `${ID}-event`,
    eventType: 'ANNOUNCEMENT',
    title: 'New announcement',
    body: ({ league, actor }) => `${actor} posted in ${league}.`,
    actorMemberId: member(ANN),
    path: '/notifications',
    ...notice,
  });

const phone = (userId: string, name = userId) =>
  registerPushDevice({ userId, token: token(name), platform: 'ios' });

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000);

async function removeFixture() {
  await prisma.pushDevice.deleteMany({ where: { userId: { startsWith: ID } } });
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: PLAYERS,
    settingsIds: [SETTINGS],
    userIds: [...USERS, ...EXTRA_USERS],
  });
}

async function seedLeague() {
  await prisma.user.createMany({
    data: USERS.map((id) => ({
      id,
      email: `${id}@statly.local`,
      passwordHash: 'x',
      displayName: id,
    })),
  });
  await prisma.player.createMany({
    data: PLAYERS.map((id) => ({ id, name: id, club: 'Test', position: 'MID', active: true })),
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 2,
      benchSize: 0,
      maxTeams: 2,
      pickSeconds: 60,
      positionLimitsJson: { DEF: 0, MID: 2, RUC: 0, FWD: 0, BENCH: 0 },
      draftType: 'SNAKE',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Thursday Footy',
      inviteCode: 'INTPUSH',
      ownerId: ANN,
      settingsId: SETTINGS,
    },
  });
  await prisma.leagueMember.createMany({
    data: USERS.map((userId, index) => ({
      id: member(userId),
      leagueId: LEAGUE,
      userId,
      teamName: `${userId} team`,
      role: index === 0 ? 'OWNER' : 'MANAGER',
      draftSlot: index + 1,
      socialStandardsAcceptedAt: new Date(),
    })),
  });
}

async function seedLiveDraft() {
  const now = Date.now();
  await prisma.draft.create({
    data: {
      id: DRAFT,
      leagueId: LEAGUE,
      seasonId: await activateLeagueSeason(prisma, LEAGUE),
      status: DraftStatus.LIVE,
      currentPick: 1,
      totalPicks: 4,
      round: 1,
      direction: DraftDirection.FORWARD,
      lobbyStatus: 'LIVE',
      startedAt: new Date(now),
      pickStartedAt: new Date(now),
      pickDeadlineAt: new Date(now + 60_000),
      clockDurationSeconds: 60,
      schedulingVersion: 1,
    },
  });
  await prisma.draftOrder.createMany({
    data: USERS.map((userId, index) => ({
      draftId: DRAFT,
      memberId: member(userId),
      slot: index + 1,
    })),
  });
}

describe('phone notifications', () => {
  afterEach(async () => {
    const pushed = await prisma.notificationDelivery.findMany({
      where: { userId: { in: USERS }, channel: 'PUSH' },
      select: { path: true, leagueId: true },
    });
    // The app only opens the pages on its own list, so every notice queued above must name one.
    expect(pushed.map(pushTarget)).toEqual(pushed);
  });

  beforeEach(async () => {
    await removeFixture();
    await seedLeague();
  });
  afterAll(async () => {
    await removeFixture();
    await prisma.$disconnect();
  });

  it('moves a phone to whoever signed in on it last, and only they can remove it', async () => {
    await phone(ANN, 'shared');
    await phone(BEN, 'shared');
    await removePushDevice({ userId: ANN, token: token('shared') });
    expect(await prisma.pushDevice.findMany({ where: { token: token('shared') } })).toEqual([
      expect.objectContaining({ userId: BEN, platform: 'ios' }),
    ]);

    await removePushDevice({ userId: BEN, token: token('shared') });
    expect(await prisma.pushDevice.count({ where: { userId: { in: USERS } } })).toBe(0);
  });

  it('keeps the phones a coach used last when they have too many', async () => {
    await prisma.pushDevice.createMany({
      data: Array.from({ length: MAX_PUSH_DEVICES_PER_USER }, (_, index) => ({
        userId: ANN,
        token: token(`old-${index}`),
        platform: 'android',
        lastSeenAt: minutesFromNow(-100 + index),
      })),
    });
    await phone(ANN, 'new');

    const kept = await prisma.pushDevice.findMany({ where: { userId: ANN } });
    expect(kept).toHaveLength(MAX_PUSH_DEVICES_PER_USER);
    expect(kept.map((device) => device.token)).toContain(token('new'));
    expect(kept.map((device) => device.token)).not.toContain(token('old-0'));
  });

  it('queues one row per coach with a phone, names filled in, and sends it once', async () => {
    await phone(BEN);
    await queue();
    await queue();
    const expo = fakeExpo();
    await sendPushesNow([`${ID}-event`], { fetchImpl: expo.fetchImpl });
    await sendPushesNow([`${ID}-event`], { fetchImpl: expo.fetchImpl });

    const [row] = await rows();
    expect(expo.sent()).toEqual([
      expect.objectContaining({
        to: token(BEN),
        title: 'New announcement',
        body: `${ANN} team posted in Thursday Footy.`,
        data: { path: '/notifications', leagueId: LEAGUE },
        collapseId: row.id,
      }),
    ]);
    expect(await rows()).toEqual([
      expect.objectContaining({ userId: BEN, channel: 'PUSH', status: 'SENT', attempts: 1 }),
    ]);
  });

  it('leaves out a coach who has turned that kind off', async () => {
    await phone(ANN);
    await phone(BEN);
    await prisma.leagueMember.update({
      where: { id: member(BEN) },
      data: { notificationSettingsJson: { tradePush: false } },
    });
    await queue({ preferenceKey: 'tradePush' });
    expect((await rows()).map((row) => row.userId)).toEqual([ANN]);
  });

  it('sends a row once when several runs start together', async () => {
    await phone(ANN);
    await phone(BEN);
    await queue();
    const expo = fakeExpo();
    await Promise.all([
      ...Array.from({ length: 4 }, () =>
        dispatchPendingPushNotifications(prisma, { fetchImpl: expo.fetchImpl })
      ),
      sendPushesNow([`${ID}-event`], { fetchImpl: expo.fetchImpl }),
    ]);
    expect(
      expo
        .sent()
        .map((message) => message.to)
        .sort()
    ).toEqual([token(ANN), token(BEN)]);
  });

  it('tries again later when Expo is down, up to three times', async () => {
    await phone(BEN);
    await queue();
    const down = vi.fn(async () => new Response('', { status: 503 })) as unknown as typeof fetch;
    const run = (minutes: number, fetchImpl: typeof fetch) =>
      dispatchPendingPushNotifications(prisma, { fetchImpl, now: minutesFromNow(minutes) });

    expect(await run(0, down)).toMatchObject({ failed: 1 });
    // Too soon to try again.
    expect(await run(0, down)).toMatchObject({ checked: 0 });
    expect(await run(5, down)).toMatchObject({ failed: 1 });
    const expo = fakeExpo();
    expect(await run(10, expo.fetchImpl)).toMatchObject({ sent: 1 });
    expect(await rows()).toEqual([
      expect.objectContaining({ status: 'SENT', attempts: 3, lastError: null }),
    ]);

    await queue({ eventKey: `${ID}-never` });
    for (const minutes of [0, 5, 10, 15]) await run(minutes, down);
    expect(down).toHaveBeenCalledTimes(5);
    expect((await rows())[1]).toMatchObject({
      status: 'FAILED',
      attempts: 3,
      lastError: 'Expo push error 503',
    });
  });

  it('drops a turn nothing knows about, and other news after an hour', async () => {
    await phone(BEN);
    await queue({ eventKey: `${ID}-clock`, eventType: 'DRAFT_ON_THE_CLOCK' });
    await queue({ eventKey: `${ID}-other` });
    const expo = fakeExpo();
    const result = await dispatchPendingPushNotifications(prisma, {
      fetchImpl: expo.fetchImpl,
      now: minutesFromNow(3),
    });
    expect(result).toMatchObject({ checked: 2, sent: 1, skipped: 1 });
    expect((await rows())[0]).toMatchObject({
      status: 'SKIPPED',
      lastError: 'The turn has passed',
    });

    await queue({ eventKey: `${ID}-late` });
    await dispatchPendingPushNotifications(prisma, {
      fetchImpl: expo.fetchImpl,
      now: minutesFromNow(61),
    });
    expect((await rows())[2]).toMatchObject({ status: 'SKIPPED', attempts: 0 });
    expect(expo.sent()).toHaveLength(1);
  });

  it('forgets a phone the app has gone from, and still reaches the other one', async () => {
    await phone(BEN, 'gone');
    await phone(BEN, 'here');
    await queue();
    const expo = fakeExpo((message) =>
      message.to === token('gone')
        ? { status: 'error', details: { error: 'DeviceNotRegistered' } }
        : { status: 'ok' }
    );
    await dispatchPendingPushNotifications(prisma, { fetchImpl: expo.fetchImpl });

    expect(await rows()).toEqual([expect.objectContaining({ status: 'SENT' })]);
    const phones = await prisma.pushDevice.findMany({ where: { userId: BEN } });
    expect(phones.map((device) => device.token)).toEqual([token('here')]);
  });

  it('reads receipts once, 15 minutes on, and spares a phone that has signed in again', async () => {
    await phone(ANN);
    await phone(BEN);
    await queue();
    const expo = fakeExpo();
    await dispatchPendingPushNotifications(prisma, { fetchImpl: expo.fetchImpl });
    const receipts = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const { ids } = JSON.parse(String(init?.body)) as { ids: string[] };
      return Response.json({
        data: Object.fromEntries(
          ids.map((id) => [id, { status: 'error', details: { error: 'DeviceNotRegistered' } }])
        ),
      });
    }) as unknown as typeof fetch;

    expect(await checkPushReceipts(prisma, { fetchImpl: receipts })).toMatchObject({ checked: 0 });
    await prisma.pushDevice.updateMany({
      where: { userId: ANN },
      data: { lastSeenAt: minutesFromNow(10) },
    });
    const later = { fetchImpl: receipts, now: minutesFromNow(16) };
    expect(await checkPushReceipts(prisma, later)).toEqual({ checked: 2, undelivered: 2 });
    expect(await checkPushReceipts(prisma, later)).toEqual({ checked: 0, undelivered: 0 });

    const phones = await prisma.pushDevice.findMany({ where: { userId: { in: USERS } } });
    expect(phones.map((device) => device.userId)).toEqual([ANN]);
    // Never sent a second time, whatever the receipt said.
    expect((await rows()).map((row) => row.status)).toEqual(['SENT', 'SENT']);
  });

  it("sends the rest when one coach's token belongs to another app", async () => {
    await phone(ANN, 'foreign');
    await phone(BEN);
    await queue();
    const sent: string[] = [];
    const expo = vi.fn(async (_url: unknown, init?: RequestInit) => {
      const messages = JSON.parse(String(init?.body)) as SentMessage[];
      if (messages.some((message) => message.to === token('foreign'))) {
        return Response.json(
          { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', message: token('foreign') }] },
          { status: 400 }
        );
      }
      sent.push(...messages.map((message) => message.to));
      return Response.json({ data: messages.map(() => ({ status: 'ok', id: 'ticket' })) });
    }) as unknown as typeof fetch;
    await dispatchPendingPushNotifications(prisma, { fetchImpl: expo });

    expect(sent).toEqual([token(BEN)]);
    expect(await rows()).toEqual([
      expect.objectContaining({
        userId: ANN,
        status: 'FAILED',
        lastError: 'Expo push error 400: PUSH_TOO_MANY_EXPERIENCE_IDS',
      }),
      expect.objectContaining({ userId: BEN, status: 'SENT' }),
    ]);
  });

  it('stops waiting for a slow Expo and never throws', async () => {
    await phone(BEN);
    await queue();
    let finish = (): void => undefined;
    const slow = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          finish = () => resolve(Response.json({ data: [{ status: 'ok', id: 'ticket' }] }));
        })
    ) as unknown as typeof fetch;
    const started = Date.now();
    await sendPushesNow([`${ID}-event`], { fetchImpl: slow, waitMs: 200 });
    expect(Date.now() - started).toBeLessThan(1_500);

    await vi.waitFor(() => expect(slow).toHaveBeenCalledOnce());
    finish();
    await vi.waitFor(async () => expect((await rows())[0].status).toBe('SENT'));
  });

  describe('in a draft', () => {
    const service = new DraftApplicationService(new RosterProjectionService(prisma));
    const pick = (userId: string, playerId: string) =>
      service.makePick({ draftId: DRAFT, actorUserId: userId, playerId });

    beforeEach(seedLiveDraft);

    it('tells the coach whose turn it now is, not one already picking', async () => {
      await phone(ANN);
      await phone(BEN);
      await pick(ANN, PLAYERS[0]);
      expect(await rows()).toEqual([
        expect.objectContaining({
          userId: BEN,
          eventKey: onTheClockPushKey(DRAFT, 2),
          eventType: 'DRAFT_ON_THE_CLOCK',
          subject: 'You are on the clock',
          textBody: 'Pick 2 in Thursday Footy is yours. Make it before the clock runs out.',
          path: `/draft/${DRAFT}`,
        }),
      ]);

      // The snake gives Ben picks 2 and 3, then Ann pick 4.
      await pick(BEN, PLAYERS[1]);
      expect(await rows()).toHaveLength(1);
      await pick(BEN, PLAYERS[2]);
      expect((await rows()).map((row) => row.userId)).toEqual([BEN, ANN]);
      // The last pick has nobody after it.
      expect((await pick(ANN, PLAYERS[3])).isComplete).toBe(true);
      expect(await rows()).toHaveLength(2);
    });

    const send = (minutes: number, expo = fakeExpo()) =>
      dispatchPendingPushNotifications(prisma, {
        fetchImpl: expo.fetchImpl,
        now: minutesFromNow(minutes),
      }).then((result) => ({ result, sent: expo.sent() }));

    it('still tells a coach whose clock runs for hours when the send is late', async () => {
      await phone(BEN);
      await pick(ANN, PLAYERS[0]);
      await prisma.draft.update({
        where: { id: DRAFT },
        data: { pickDeadlineAt: minutesFromNow(12 * 60) },
      });
      const { result, sent } = await send(3 * 60);
      expect(result).toMatchObject({ sent: 1 });
      // A phone that is off is told for as long as the turn lasts.
      expect(sent[0].ttl).toBeGreaterThan(8 * 60 * 60);
    });

    it('does not tell a coach whose turn has passed or whose draft is paused', async () => {
      await phone(ANN);
      await phone(BEN);
      await pick(ANN, PLAYERS[0]);
      await pick(BEN, PLAYERS[1]);
      await pick(BEN, PLAYERS[2]);
      await service.pauseDraft({ draftId: DRAFT, actorUserId: ANN });
      const { result, sent } = await send(0);
      expect(result).toMatchObject({ sent: 0, skipped: 2 });
      expect(sent).toEqual([]);

      // The clock starts again, so the coach on it is told after all.
      await service.resumeDraft({ draftId: DRAFT, actorUserId: ANN });
      expect((await send(0)).sent).toEqual([
        expect.objectContaining({ to: token(ANN), title: 'You are on the clock' }),
      ]);
    });

    it('tells the coach again after a long pause, not after a short one', async () => {
      await phone(BEN);
      await pick(ANN, PLAYERS[0]);
      expect((await send(0)).sent).toHaveLength(1);
      const restart = async () => {
        await service.pauseDraft({ draftId: DRAFT, actorUserId: ANN });
        await service.resumeDraft({ draftId: DRAFT, actorUserId: ANN });
        return (await send(0)).sent;
      };
      expect(await restart()).toEqual([]);
      await prisma.notificationDelivery.updateMany({
        where: { userId: BEN },
        data: { sentAt: minutesFromNow(-60) },
      });
      expect(await restart()).toHaveLength(1);
    });

    it('tells the coach a pick was traded to, not the one it came from', async () => {
      await phone(ANN);
      await phone(BEN);
      // Ann's round 2 pick (4) for Ben's round 1 pick (2): Ann, Ann, Ben, Ben.
      await prisma.draftPickOwnership.createMany({
        data: [
          { draftId: DRAFT, round: 1, originalSlot: 2, ownerMemberId: member(ANN) },
          { draftId: DRAFT, round: 2, originalSlot: 1, ownerMemberId: member(BEN) },
        ],
      });
      await pick(ANN, PLAYERS[0]);
      expect(await rows()).toEqual([]);
      await pick(ANN, PLAYERS[1]);
      expect(await rows()).toEqual([
        expect.objectContaining({ userId: BEN, eventKey: onTheClockPushKey(DRAFT, 3) }),
      ]);
    });

    it('tells the coach of the first pick a keeper has not filled when the draft starts', async () => {
      await phone(ANN);
      await phone(BEN);
      // A draft needs four teams to start.
      for (const [index, userId] of EXTRA_USERS.entries()) {
        await prisma.user.create({
          data: {
            id: userId,
            email: `${userId}@statly.local`,
            passwordHash: 'x',
            displayName: userId,
            leagues: {
              create: {
                id: member(userId),
                leagueId: LEAGUE,
                teamName: `${userId} team`,
                role: 'MANAGER',
                draftSlot: index + 3,
              },
            },
          },
        });
        await prisma.draftOrder.create({
          data: { draftId: DRAFT, memberId: member(userId), slot: index + 3 },
        });
      }
      const { seasonId } = await prisma.draft.update({
        where: { id: DRAFT },
        data: {
          status: DraftStatus.SCHEDULED,
          lobbyStatus: 'WAITING',
          startedAt: null,
          pickStartedAt: null,
          pickDeadlineAt: null,
        },
      });
      await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { keeperCount: 1 } });
      await prisma.leagueKeeper.create({
        data: {
          leagueId: LEAGUE,
          seasonId: seasonId!,
          memberId: member(ANN),
          playerId: PLAYERS[0],
        },
      });
      await service.startDraft({ draftId: DRAFT, actorUserId: ANN });
      expect(await rows()).toEqual([
        expect.objectContaining({ userId: BEN, eventKey: onTheClockPushKey(DRAFT, 2) }),
      ]);
    });

    it('keeps the pick when the notification cannot be written', async () => {
      await phone(BEN);
      await prisma.$executeRaw`ALTER TABLE "NotificationDelivery" RENAME COLUMN "path" TO "path_away"`;
      try {
        await expect(pick(ANN, PLAYERS[0])).resolves.toMatchObject({ currentPick: 2 });
      } finally {
        await prisma.$executeRaw`ALTER TABLE "NotificationDelivery" RENAME COLUMN "path_away" TO "path"`;
      }
      expect(await prisma.pick.count({ where: { draftId: DRAFT } })).toBe(1);
      expect(await rows()).toEqual([]);
    });
  });

  describe('from the chat and boards', () => {
    let sequence = 0;
    const key = () => `${ID}-command-${(sequence += 1)}`;
    const settings = (userId: string, social: Record<string, boolean>) =>
      prisma.leagueMember.update({
        where: { id: member(userId) },
        data: { notificationSettingsJson: { social } },
      });
    const message = (content: string) =>
      sendDirectMessage(LEAGUE, ANN, {
        memberId: member(BEN),
        content,
        idempotencyKey: key(),
      });
    const post = async (userId: string, slug: string, isAnnouncement = false) => {
      const { categories } = await getLeagueSocialSummary(LEAGUE, userId);
      return createSocialPost(LEAGUE, userId, {
        categoryId: categories.find((category) => category.key === slug)?.id,
        title: 'Finals',
        body: 'Who is in?',
        isAnnouncement,
        idempotencyKey: key(),
      });
    };

    beforeEach(async () => {
      await activateLeagueSeason(prisma, LEAGUE);
      await phone(ANN);
      await phone(BEN);
    });

    it('tells the other coach about a direct message without its words, and sends it', async () => {
      const { conversationId } = await message('My secret trade plan');
      expect(await rows()).toEqual([
        expect.objectContaining({
          userId: BEN,
          status: 'SENT',
          textBody: `${ANN} team sent you a message in Thursday Footy.`,
          path: `/chat/${conversationId}`,
        }),
      ]);
      expect(JSON.stringify(defaultExpo.sent())).not.toContain('secret');

      await prisma.socialConversationMember.updateMany({
        where: { conversationId, userId: BEN },
        data: { mutedAt: new Date() },
      });
      await message('Are you there?');
      expect(await rows()).toHaveLength(1);
    });

    it('leaves out a coach who has turned chat off', async () => {
      await settings(BEN, { chatInApp: false });
      await message('Hello');
      expect(await rows()).toEqual([]);
    });

    it('tells coaches about a mention, a reply and an announcement, not a plain post', async () => {
      await createSocialMessage(LEAGUE, ANN, {
        content: `Your turn <@${member(BEN)}>`,
        idempotencyKey: key(),
      });
      const annsPost = await post(ANN, 'general');
      await createSocialReply(LEAGUE, BEN, annsPost.id, { body: 'Me', idempotencyKey: key() });
      const announcement = await post(ANN, 'announcements', true);

      expect(
        (await rows()).map((row) => [row.userId, row.eventType, row.path, row.status])
      ).toEqual([
        [BEN, 'MENTION', '/chat/league', 'SENT'],
        [ANN, 'REPLY', `/chat/posts/${annsPost.id}`, 'SENT'],
        [BEN, 'ANNOUNCEMENT', `/chat/posts/${announcement.id}`, 'SENT'],
      ]);
    });

    it('never tells a coach about somebody they have blocked', async () => {
      const bensPost = await post(BEN, 'general');
      await prisma.socialBlock.create({ data: { blockerUserId: BEN, blockedUserId: ANN } });
      await createSocialMessage(LEAGUE, ANN, {
        content: `<@${member(BEN)}>`,
        idempotencyKey: key(),
      });
      await createSocialReply(LEAGUE, ANN, bensPost.id, { body: 'Me', idempotencyKey: key() });
      await post(ANN, 'announcements', true);
      await message('Hello').catch(() => undefined);
      await prisma.socialBlock.deleteMany({ where: { blockerUserId: BEN } });
      expect(await rows()).toEqual([]);
    });

    it('leaves a coach out of a group message from somebody they have blocked', async () => {
      const { conversationId } = await message('Hello');
      await prisma.socialConversation.update({
        where: { id: conversationId },
        data: { kind: 'GROUP', uniqueKey: null, name: 'Trades' },
      });
      const toGroup = () =>
        sendConversationMessage(LEAGUE, ANN, conversationId, {
          content: 'All in',
          idempotencyKey: key(),
        });
      await toGroup();
      expect(await rows()).toHaveLength(2);

      await prisma.socialBlock.create({ data: { blockerUserId: BEN, blockedUserId: ANN } });
      await toGroup();
      await prisma.socialBlock.deleteMany({ where: { blockerUserId: BEN } });
      expect(await rows()).toHaveLength(2);
    });
  });

  it('tells both coaches how their waiver claims for one player ended', async () => {
    const seasonId = await activateLeagueSeason(prisma, LEAGUE);
    await prisma.draft.create({
      data: { id: DRAFT, leagueId: LEAGUE, seasonId, status: 'COMPLETED', totalPicks: 0 },
    });
    await phone(ANN);
    await phone(BEN);
    const store = new PrismaWaiverClaimStore(prisma);
    for (const userId of USERS) {
      await store.submitClaim({
        leagueId: LEAGUE,
        userId,
        teamId: member(userId),
        playerId: PLAYERS[0],
        priority: 1,
        waiverSettings: { system: 'PRIORITY' },
      });
    }
    await prisma.teamAction.updateMany({
      where: { leagueId: LEAGUE, status: 'PENDING' },
      data: { processingAt: minutesFromNow(-1) },
    });
    await new WaiverProcessingService(prisma, store).processLeague({ leagueId: LEAGUE });

    const pushed = await rows();
    expect(pushed.map((row) => [row.status, row.path])).toEqual([
      ['SENT', '/waivers'],
      ['SENT', '/waivers'],
    ]);
    expect(pushed.map((row) => row.textBody).sort()).toEqual([
      `You won ${PLAYERS[0]} on waivers in Thursday Footy.`,
      `Your waiver claim for ${PLAYERS[0]} in Thursday Footy did not go through.`,
    ]);

    // The bell says the same, each coach seeing only their own claim, and the loser is told why.
    const bells: string[][][] = [];
    for (const userId of USERS) {
      bells.push((await topBarBell(userId)).items.map((item) => [item.title, item.href]));
    }
    const link = `/leagues/${LEAGUE}?tab=waivers`;
    expect(bells.sort()).toEqual([
      [[`You won ${PLAYERS[0]} on waivers`, link]],
      [[`Your waiver claim for ${PLAYERS[0]} missed: Player already owned`, link]],
    ]);
  });

  it('tells a coach about a trade offer unless trades are turned off', async () => {
    await phone(BEN);
    const offer = (tradeId: string) =>
      notifyTradeProposal({
        leagueId: LEAGUE,
        tradeId,
        proposerUserId: ANN,
        recipientMemberId: member(BEN),
      });
    const pushes = async () => (await rows()).filter((row) => row.channel === 'PUSH');
    await offer('trade-1');
    expect(await pushes()).toEqual([
      expect.objectContaining({
        userId: BEN,
        status: 'SENT',
        subject: 'New trade offer',
        textBody: `${ANN} team sent you a trade offer in Thursday Footy.`,
        path: '/trades/trade-1',
      }),
    ]);

    await prisma.leagueMember.update({
      where: { id: member(BEN) },
      data: { notificationSettingsJson: { tradePush: false } },
    });
    await offer('trade-2');
    expect(await pushes()).toHaveLength(1);
  });
});
