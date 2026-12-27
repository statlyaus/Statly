/**
 * Tip reminder emails against the migrated PostgreSQL schema: who is queued one and when, what is
 * checked again before it is sent, and the switch and unsubscribe link that turn them off.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

const firebase = vi.hoisted(() => ({ disabled: true, verified: true }));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: {
    getUsers: async (ids: { uid: string }[]) => ({
      users: ids.map(({ uid }) => ({
        uid,
        email: `${uid}@example.com`,
        emailVerified: firebase.verified,
        disabled: false,
      })),
    }),
  },
  firebaseAdminIsDisabled: () => firebase.disabled,
}));

import { prisma } from '@/lib/prisma';
import { dispatchPendingEmailNotifications } from '@/server/notifications/emailDispatcher';
import {
  readEmailSubscription,
  unsubscribeFromEmails,
} from '@/server/notifications/emailUnsubscribe';
import { createUnsubscribeToken } from '@/server/notifications/unsubscribeToken';
import {
  queueDueTipReminders,
  setTipReminders,
  tipRemindersOn,
} from '@/server/tipping/tipReminders';

const SEASON = 2097;
const KEEN = 'tip-reminder-int-keen';
const DONE = 'tip-reminder-int-done';
const OFF = 'tip-reminder-int-off';
const USERS = [KEEN, DONE, OFF];
const FIRST = new Date(`${SEASON}-04-02T08:30:00Z`);
const before = (hours: number) => new Date(FIRST.getTime() - hours * 3_600_000);
const UIDS = [`${SEASON}-R5-GEE-HAW`, `${SEASON}-R5-CAR-RIC`];

const row = (matchUid: string, homeTeam: string, awayTeam: string, startTimeUtc: Date) => ({
  matchUid,
  season: SEASON,
  roundNumber: 5,
  homeTeam,
  awayTeam,
  venue: 'M.C.G.',
  startTimeUtc,
  status: 'scheduled' as const,
  confirmedByeTeamsJson: [],
});

const tip = (userId: string, matchUid: string, pickedClub: string) =>
  prisma.tip.create({ data: { userId, matchUid, season: SEASON, round: 5, pickedClub } });

const deliveries = () => prisma.notificationDelivery.findMany({ where: { userId: { in: USERS } } });

async function cleanup() {
  await prisma.tippingComp.deleteMany({ where: { ownerId: { in: USERS } } });
  await prisma.tip.deleteMany({ where: { season: SEASON } });
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });
  await prisma.user.deleteMany({ where: { id: { in: USERS } } });
}

async function dispatch(now: Date) {
  const sent: { from: string; to: string[]; headers: Record<string, string> }[] = [];
  await dispatchPendingEmailNotifications(prisma, {
    apiKey: 'test-key',
    fromAddress: 'Statly Fantasy <notifications@statly.com.au>',
    now,
    fetchImpl: async (_url, init) => {
      sent.push(JSON.parse(String(init?.body)));
      return Response.json({ id: 'resend-1' });
    },
  });
  return sent;
}

describe('tip reminders', () => {
  beforeEach(async () => {
    firebase.disabled = false;
    firebase.verified = true;
    vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', 'test-secret');
    await cleanup();
    await prisma.user.createMany({
      data: USERS.map((id) => ({
        id,
        email: `${id}@statly.local`,
        passwordHash: 'x',
        displayName: id,
        tippingReminders: id !== OFF,
      })),
    });
    await prisma.aflMatch.createMany({
      data: [
        row(UIDS[0], 'Geelong', 'Hawthorn', FIRST),
        row(UIDS[1], 'Carlton', 'Richmond', new Date(FIRST.getTime() + 86_400_000)),
      ],
    });
    await tip(KEEN, UIDS[0], 'Geelong');
    await tip(DONE, UIDS[0], 'Geelong');
    await tip(DONE, UIDS[1], 'Carlton');
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await cleanup();
  });

  it('counts a match as tipped only when no comp is still waiting for a tip on it', async () => {
    const comp = (id: string) =>
      prisma.tippingComp.create({
        data: {
          id,
          name: id,
          season: SEASON,
          inviteCode: id,
          ownerId: KEEN,
          members: { create: { userId: KEEN, displayName: 'Keen', ownTips: true } },
        },
      });
    const own = (compId: string) =>
      prisma.tippingCompTip.create({
        data: { compId, userId: KEEN, matchUid: UIDS[1], pickedClub: 'Carlton' },
      });
    await comp('tip-reminder-a');
    await comp('tip-reminder-b');
    await own('tip-reminder-a');
    expect(await queueDueTipReminders(before(23))).toEqual({ queued: 1 });

    // Tipped in the other comp too, between queueing the email and sending it.
    await own('tip-reminder-b');
    expect(await dispatch(before(22))).toEqual([]);
    await prisma.notificationDelivery.deleteMany({ where: { userId: { in: USERS } } });
    expect(await queueDueTipReminders(before(22))).toEqual({ queued: 0 });
  });

  it('queues one email per round for people who asked and still have matches to tip', async () => {
    expect(await queueDueTipReminders(before(25))).toEqual({ queued: 0 });
    expect(await queueDueTipReminders(before(23))).toEqual({ queued: 1 });
    expect(await queueDueTipReminders(before(22))).toEqual({ queued: 0 });

    const [email, ...others] = await deliveries();
    expect(others).toEqual([]);
    expect(email).toMatchObject({
      userId: KEEN,
      eventKey: `tipping-reminder:${SEASON}:5`,
      subject: 'Round 5: you have 1 match left to tip',
    });
    expect(email.textBody).toContain(
      'The first match of Round 5 starts on Tuesday 2 April at 7:30 pm AEDT.'
    );
    expect(email.textBody).toContain(
      `https://tipping.statly.com.au/tipping/play?season=${SEASON}&round=5`
    );
    expect(email.htmlBody).toContain('Statly Tipping');
  });

  it('is not put off by a postponed match from an earlier round', async () => {
    const round4 = (matchUid: string, home: string, away: string, start: Date) => ({
      ...row(matchUid, home, away, start),
      roundNumber: 4,
    });
    await prisma.aflMatch.createMany({
      data: [
        round4(`${SEASON}-R4-SYD-ADE`, 'Sydney', 'Adelaide', before(170)),
        round4(`${SEASON}-R4-ESS-NM`, 'Essendon', 'North Melbourne', before(4)),
      ],
    });
    expect(await queueDueTipReminders(before(5))).toEqual({ queued: 1 });
    expect((await deliveries())[0].eventKey).toBe(`tipping-reminder:${SEASON}:5`);
  });

  it('queues nothing when the round is about to start', async () => {
    expect(await queueDueTipReminders(before(1))).toEqual({ queued: 0 });
  });

  it('queues nothing once the round has started', async () => {
    expect(await queueDueTipReminders(new Date(FIRST.getTime() + 60_000))).toEqual({ queued: 0 });
  });

  it('counts a tip left on a match whose home and away were swapped', async () => {
    await prisma.aflMatch.create({
      data: {
        ...row(
          `${SEASON}-R5-RIC-CAR`,
          'Richmond',
          'Carlton',
          new Date(FIRST.getTime() + 86_400_000)
        ),
        lastUpdatedAt: new Date(Date.now() + 60_000),
      },
    });
    await queueDueTipReminders(before(23));
    expect((await deliveries()).map((email) => email.userId)).toEqual([KEEN]);
  });

  /** Queued now, so the sender's own 24-hour limit does not come into it. */
  async function queued() {
    await queueDueTipReminders(before(23));
    await prisma.notificationDelivery.updateMany({
      where: { userId: KEEN },
      data: { createdAt: before(23) },
    });
  }

  it('sends it as Statly Tipping, with a link that turns off only tip reminders', async () => {
    await queued();
    const [email, ...others] = await dispatch(before(22));
    expect(others).toEqual([]);
    expect(email.from).toBe('Statly Tipping <notifications@statly.com.au>');
    expect(email.to).toEqual([`${KEEN}@example.com`]);

    expect(email.headers['List-Unsubscribe']).toContain('https://tipping.statly.com.au/');
    const token = new URL(email.headers['List-Unsubscribe'].slice(1, -1)).searchParams.get(
      'token'
    )!;
    vi.useFakeTimers({ now: before(20), toFake: ['Date'] });
    try {
      expect(await readEmailSubscription(token)).toMatchObject({ state: 'on', topic: 'tipping' });
      await unsubscribeFromEmails(token);
      expect(await readEmailSubscription(token)).toMatchObject({ state: 'off', topic: 'tipping' });
    } finally {
      vi.useRealTimers();
    }
    expect(await tipRemindersOn(KEEN)).toBe(false);
    expect(await tipRemindersOn(DONE)).toBe(true);
  });

  it.each([
    ['tipped since', () => tip(KEEN, UIDS[1], 'Carlton'), 22, 'Every match is tipped'],
    ['turned them off', () => setTipReminders(KEEN, false), 22, 'Tip reminders turned off'],
    ['the round started', async () => undefined, -1, 'The round has started'],
  ])('sends nothing when they %s', async (_label, change, hours, reason) => {
    await queued();
    await change();
    // The start is only an hour or so past the 24-hour limit's edge, so keep the row young.
    await prisma.notificationDelivery.updateMany({
      where: { userId: KEEN },
      data: { createdAt: before(hours + 1) },
    });
    expect(await dispatch(before(hours))).toEqual([]);
    expect((await deliveries())[0]).toMatchObject({ status: 'SKIPPED', lastError: reason });
  });

  it('leaves tip reminders on when a league email link is used', async () => {
    await unsubscribeFromEmails(createUnsubscribeToken({ userId: KEEN }));
    expect(await tipRemindersOn(KEEN)).toBe(true);
  });

  it('turns on only for a verified address, and off for anyone', async () => {
    firebase.verified = false;
    expect(await setTipReminders(OFF, true)).toMatchObject({ ok: false, code: 'email-unverified' });
    expect(await tipRemindersOn(OFF)).toBe(false);
    expect(await setTipReminders(KEEN, false)).toMatchObject({ ok: true });
    firebase.verified = true;
    expect(await setTipReminders(OFF, true)).toMatchObject({ ok: true });
    expect(await tipRemindersOn(OFF)).toBe(true);
  });
});
