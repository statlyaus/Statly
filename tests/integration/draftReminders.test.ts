/**
 * Draft reminders against PostgreSQL: a due reminder is posted to the league's Activity feed once,
 * recorded with its league and season, and never posted again, even by two runs at the same moment.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { prisma } from '@/lib/prisma';
import { sendDueDraftReminders } from '@/server/draft/draftReminders';

import { deleteLeagueFixtures } from './helpers/deleteLeagueFixtures';
import { activateLeagueSeason } from './helpers/leagueSeason';

// Phone notifications go to Expo, which no test may reach.
vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', 'integration-test-secret-with-enough-length');
vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));

const LEAGUE = 'int-draft-reminders-league';
const SETTINGS = 'int-draft-reminders-settings';
const USER = 'int-draft-reminders-user';
const QUIET = 'int-draft-reminders-quiet';
const DRAFT = 'int-draft-reminders-draft';
// 7:30 pm Saturday 14 March in Melbourne (daylight saving, UTC+11).
const START = new Date('2026-03-14T08:30:00Z');
const hoursBefore = (hours: number, start = START) =>
  new Date(start.getTime() - hours * 60 * 60 * 1000);

let seasonId: string;

const removeFixture = async () => {
  await prisma.pushDevice.deleteMany({ where: { userId: { in: [USER, QUIET] } } });
  await prisma.notificationDelivery.deleteMany({ where: { userId: { in: [USER, QUIET] } } });
  await deleteLeagueFixtures(prisma, {
    leagueIds: [LEAGUE],
    playerIds: [],
    settingsIds: [SETTINGS],
    userIds: [USER, QUIET],
  });
};

async function createFixture({
  remindersEnabled = true,
  status = 'SCHEDULED' as const,
}: { remindersEnabled?: boolean; status?: 'SCHEDULED' | 'LIVE' } = {}) {
  await prisma.user.create({
    data: { id: USER, email: `${USER}@statly.local`, passwordHash: 'x', displayName: USER },
  });
  await prisma.leagueSettings.create({
    data: {
      id: SETTINGS,
      rosterSize: 4,
      benchSize: 0,
      maxTeams: 2,
      pickSeconds: 60,
      draftType: 'SNAKE',
      startAt: START,
      timeZone: 'Australia/Melbourne',
    },
  });
  await prisma.league.create({
    data: {
      id: LEAGUE,
      name: 'Reminders',
      inviteCode: 'INTDRREM',
      ownerId: USER,
      settingsId: SETTINGS,
    },
  });
  seasonId = await activateLeagueSeason(prisma, LEAGUE);
  await prisma.draft.create({
    data: {
      id: DRAFT,
      leagueId: LEAGUE,
      seasonId,
      status,
      totalPicks: 8,
      remindersEnabled,
    },
  });
}

const reminderPosts = () =>
  prisma.socialMessage.findMany({
    where: { leagueId: LEAGUE, relatedEntityType: 'draft.reminder' },
    orderBy: { createdAt: 'asc' },
  });
const deliveries = () =>
  prisma.draftReminderDelivery.findMany({ where: { draftId: DRAFT }, orderBy: { sentAt: 'asc' } });
const sentHere = (run: Awaited<ReturnType<typeof sendDueDraftReminders>>) =>
  run.sent.filter((reminder) => reminder.draftId === DRAFT);

beforeEach(removeFixture);
afterAll(async () => {
  await removeFixture();
  await prisma.$disconnect();
});

describe('sendDueDraftReminders', () => {
  it('posts a due reminder once and records it with its league and season', async () => {
    await createFixture();

    const first = await sendDueDraftReminders(hoursBefore(20));
    const second = await sendDueDraftReminders(hoursBefore(19));

    expect(sentHere(first)).toEqual([{ leagueId: LEAGUE, draftId: DRAFT, kind: 'DAY_BEFORE' }]);
    expect(sentHere(second)).toEqual([]);
    const posts = await reminderPosts();
    expect(posts).toHaveLength(1);
    expect(posts[0]).toMatchObject({
      seasonId,
      type: 'SYSTEM',
      relatedEntityId: DRAFT,
      content: 'Draft reminder: the draft starts at 7:30 pm AEDT on Saturday 14 March.',
    });
    expect(await deliveries()).toMatchObject([
      {
        leagueId: LEAGUE,
        seasonId,
        kind: 'DAY_BEFORE',
        draftStartAt: START,
        socialMessageId: posts[0]?.id,
      },
    ]);
    // The Activity outbox event is what delivers the post live and lights the unread badge.
    expect(
      await prisma.socialOutboxEvent.count({
        where: { leagueId: LEAGUE, seasonId, channel: 'ACTIVITY', aggregateId: posts[0]?.id },
      })
    ).toBe(1);
  });

  it('emails the coaches and tells their phones, except one who turned draft reminders off', async () => {
    await createFixture();
    for (const userId of [USER, QUIET]) {
      if (userId === QUIET) {
        await prisma.user.create({
          data: {
            id: QUIET,
            email: `${QUIET}@statly.local`,
            passwordHash: 'x',
            displayName: QUIET,
          },
        });
      }
      await prisma.leagueMember.create({
        data: {
          id: `${userId}-member`,
          leagueId: LEAGUE,
          userId,
          role: 'MANAGER',
          teamName: userId,
          status: 'ACTIVE',
          ...(userId === QUIET ? { notificationSettingsJson: { draftReminder: false } } : {}),
        },
      });
      await prisma.pushDevice.create({
        data: { userId, token: `ExponentPushToken[${userId}]`, platform: 'ios' },
      });
    }

    await sendDueDraftReminders(hoursBefore(20));
    await sendDueDraftReminders(hoursBefore(19));

    const told = await prisma.notificationDelivery.findMany({
      where: { userId: { in: [USER, QUIET] } },
      orderBy: { channel: 'asc' },
      select: {
        userId: true,
        channel: true,
        eventType: true,
        subject: true,
        textBody: true,
        path: true,
      },
    });
    expect(told).toHaveLength(2);
    expect(told.map(({ userId, eventType }) => [userId, eventType])).toEqual([
      [USER, 'DRAFT_REMINDER'],
      [USER, 'DRAFT_REMINDER'],
    ]);
    expect(told.find((row) => row.channel === 'PUSH')).toMatchObject({
      subject: 'Your draft is coming up',
      path: `/draft/${DRAFT}`,
      textBody: 'Reminders: the draft starts at 7:30 pm AEDT on Saturday 14 March.',
    });
  });

  it('posts once when two runs race for the same reminder', async () => {
    await createFixture();

    const runs = await Promise.all([
      sendDueDraftReminders(hoursBefore(20)),
      sendDueDraftReminders(hoursBefore(20)),
    ]);

    expect(runs.flatMap(sentHere)).toHaveLength(1);
    expect(runs.flatMap((run) => run.failedLeagueIds)).not.toContain(LEAGUE);
    expect(await reminderPosts()).toHaveLength(1);
    expect(await deliveries()).toHaveLength(1);
  });

  it('posts the starting-soon reminder after the day-before one', async () => {
    await createFixture();

    await sendDueDraftReminders(hoursBefore(20));
    const soon = await sendDueDraftReminders(hoursBefore(1.5));

    expect(sentHere(soon)).toEqual([{ leagueId: LEAGUE, draftId: DRAFT, kind: 'STARTING_SOON' }]);
    expect((await deliveries()).map((delivery) => delivery.kind)).toEqual([
      'DAY_BEFORE',
      'STARTING_SOON',
    ]);
  });

  it('posts fresh reminders when the draft is rescheduled', async () => {
    await createFixture();
    await sendDueDraftReminders(hoursBefore(20));

    const newStart = new Date(START.getTime() + 2 * 24 * 60 * 60 * 1000);
    await prisma.leagueSettings.update({ where: { id: SETTINGS }, data: { startAt: newStart } });
    const run = await sendDueDraftReminders(hoursBefore(20, newStart));

    expect(sentHere(run)).toEqual([{ leagueId: LEAGUE, draftId: DRAFT, kind: 'DAY_BEFORE' }]);
    expect((await deliveries()).map((delivery) => delivery.draftStartAt)).toEqual([
      START,
      newStart,
    ]);
  });

  it.each([
    ['more than a day out', {}, 30],
    ['already started', {}, -0.5],
    ['switched off by the commissioner', { remindersEnabled: false }, 20],
    ['already live', { status: 'LIVE' as const }, 1],
  ])('posts nothing for a draft %s', async (_label, fixture, hours) => {
    await createFixture(fixture);

    const run = await sendDueDraftReminders(hoursBefore(hours));

    expect(sentHere(run)).toEqual([]);
    expect(await reminderPosts()).toHaveLength(0);
    expect(await deliveries()).toHaveLength(0);
  });
});
