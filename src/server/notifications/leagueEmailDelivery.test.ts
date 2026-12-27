import type { NotificationDelivery, Prisma } from '@prisma/client';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  prisma: {
    leagueMember: { findFirst: vi.fn() },
    notificationDelivery: {
      createMany: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
  },
  getUsers: vi.fn(),
  firebaseAdminIsDisabled: vi.fn(() => false),
  warn: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({ prisma: mocks.prisma }));
vi.mock('@/lib/logger', () => ({
  logger: { warn: mocks.warn, error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminAuth: { getUsers: mocks.getUsers },
  firebaseAdminIsDisabled: mocks.firebaseAdminIsDisabled,
}));

import { buildExternalUserEmail } from '@/lib/externalUserEmail';

import { dispatchPendingEmailNotifications } from './emailDispatcher';
import { enqueueLeagueEventEmail } from './fantasyEmailEvents';

const COACH = 'coach-uid';
const REAL_ADDRESS = 'coach@example.com';
const NOW = new Date('2026-12-24T09:00:00Z');

let rows: NotificationDelivery[];
let firebaseUsers: Array<Record<string, unknown>>;
let memberSettings: Record<string, unknown> | null;
let isMember: boolean;
let clock: Date;

/** Stores what is queued and reads it back, the way the table does between queueing and sending. */
function useInMemoryOutbox() {
  mocks.prisma.notificationDelivery.createMany.mockImplementation(
    async ({ data }: { data: Prisma.NotificationDeliveryCreateManyInput[] }) => {
      for (const row of data) {
        rows.push({
          id: `delivery-${rows.length + 1}`,
          recipientEmail: null,
          providerMessageId: null,
          attempts: 0,
          lastError: null,
          sentAt: null,
          createdAt: NOW,
          updatedAt: NOW,
          ...row,
        } as NotificationDelivery);
      }
      return { count: data.length };
    }
  );
  const isUnfinished = (row: NotificationDelivery) =>
    row.status === 'PENDING' || (row.status === 'FAILED' && row.attempts < 3);
  mocks.prisma.notificationDelivery.findMany.mockImplementation(
    async ({ where }: { where: { OR: [unknown, { updatedAt: { lte: Date } }] } }) =>
      rows
        .filter(
          (row) =>
            isUnfinished(row) &&
            row.attempts < 3 &&
            (row.attempts === 0 || row.updatedAt <= where.OR[1].updatedAt.lte)
        )
        .map((row) => ({ ...row }))
  );
  mocks.prisma.notificationDelivery.updateMany.mockImplementation(
    async ({
      where,
      data,
    }: {
      where: {
        id?: string;
        status?: string;
        attempts?: number;
        createdAt?: { lt: Date };
        eventType?: string | object;
      };
      data: object;
    }) => {
      const matches = rows.filter((row) =>
        where.createdAt
          ? isUnfinished(row) &&
            row.createdAt < where.createdAt.lt &&
            (typeof where.eventType !== 'string' || row.eventType === where.eventType)
          : row.id === where.id && row.status === where.status && row.attempts === where.attempts
      );
      matches.forEach((row) => Object.assign(row, data, { updatedAt: clock }));
      return { count: matches.length };
    }
  );
  mocks.prisma.notificationDelivery.update.mockImplementation(
    async ({ where, data }: { where: { id: string }; data: object }) =>
      Object.assign(rows.find((row) => row.id === where.id) as object, data, {
        updatedAt: clock,
      })
  );
}

function queueTradeOffer(userId = COACH) {
  return enqueueLeagueEventEmail({
    leagueId: 'league-1',
    userId,
    preferenceKey: 'tradeAlerts',
    eventKey: `trade:proposed:${userId}`,
    eventType: 'TRADE_PROPOSED',
    subject: 'New trade offer',
    heading: 'New trade offer',
    bodyLines: ['Check your league trade centre.'],
  });
}

const resendOk = () => new Response(JSON.stringify({ id: 'resend-1' }), { status: 200 });

function dispatch(fetchImpl: typeof fetch) {
  return dispatchPendingEmailNotifications(mocks.prisma as never, {
    apiKey: 're_test_key',
    fetchImpl,
    now: clock,
  });
}

function sentBody(fetchMock: ReturnType<typeof vi.fn<typeof fetch>>, call = 0) {
  return JSON.parse(String(fetchMock.mock.calls[call]?.[1]?.body)) as {
    to: string[];
    headers: Record<string, string>;
  };
}

describe('league emails from queue to Resend', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', 'test-secret');
    rows = [];
    memberSettings = null;
    isMember = true;
    clock = NOW;
    firebaseUsers = [{ uid: COACH, email: REAL_ADDRESS, emailVerified: true, disabled: false }];
    mocks.firebaseAdminIsDisabled.mockReturnValue(false);
    // The User row only ever holds the placeholder; Firebase Authentication holds the real address.
    mocks.prisma.leagueMember.findFirst.mockImplementation(
      async ({ where }: { where: { userId: string } }) =>
        isMember
          ? {
              notificationSettingsJson: memberSettings,
              user: { email: buildExternalUserEmail(where.userId) },
            }
          : null
    );
    mocks.getUsers.mockImplementation(async (ids: Array<{ uid: string }>) => ({
      users: firebaseUsers.filter((user) => ids.some(({ uid }) => uid === user.uid)),
      notFound: ids.filter(({ uid }) => !firebaseUsers.some((user) => user.uid === uid)),
    }));
    useInMemoryOutbox();
  });

  it('sends to the address on the Firebase account, never the stored placeholder', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(resendOk());

    await queueTradeOffer();
    const result = await dispatch(fetchMock);

    expect(sentBody(fetchMock).to).toEqual([REAL_ADDRESS]);
    expect(result).toEqual({ checked: 1, sent: 1, failed: 0, skipped: 0 });
    expect(rows[0]).toMatchObject({ status: 'SENT', providerMessageId: 'resend-1' });
    // Only the send itself sees the address: it is not copied into the queue row.
    expect(JSON.stringify(rows)).not.toContain(REAL_ADDRESS);
  });

  it('points the one-click unsubscribe at the fantasy host, which serves it', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(resendOk());

    await queueTradeOffer();
    await dispatch(fetchMock);

    expect(sentBody(fetchMock).headers['List-Unsubscribe']).toMatch(
      /^<https:\/\/fantasy\.statly\.com\.au\/api\/notifications\/unsubscribe\?token=/
    );
  });

  it.each([
    ['a test bot with no Firebase account', 'test-bot-1', null],
    ['an account with no email', COACH, { uid: COACH, disabled: false }],
    [
      'an unverified address',
      COACH,
      { uid: COACH, email: REAL_ADDRESS, emailVerified: false, disabled: false },
    ],
    [
      'a disabled account',
      COACH,
      { uid: COACH, email: REAL_ADDRESS, emailVerified: true, disabled: true },
    ],
    [
      'a placeholder address',
      COACH,
      { uid: COACH, email: 'firebase_ab12@statly.local', emailVerified: true, disabled: false },
    ],
  ])('skips %s once and never retries it', async (_name, userId, account) => {
    firebaseUsers = account ? [account] : [];
    const fetchMock = vi.fn<typeof fetch>();

    await queueTradeOffer(userId);
    const first = await dispatch(fetchMock);
    const second = await dispatch(fetchMock);

    expect(first).toEqual({ checked: 1, sent: 0, failed: 0, skipped: 1 });
    expect(second.checked).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({ status: 'SKIPPED', attempts: 0 });
    expect(rows[0].lastError).toBeTruthy();
    expect(rows[0].lastError).not.toContain('@');
  });

  it('skips every row when Firebase Admin is turned off, as in local development', async () => {
    mocks.firebaseAdminIsDisabled.mockReturnValue(true);
    const fetchMock = vi.fn<typeof fetch>();

    await queueTradeOffer();

    expect(await dispatch(fetchMock)).toEqual({ checked: 1, sent: 0, failed: 0, skipped: 1 });
    expect(mocks.getUsers).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('leaves rows pending, with no attempt used, when Firebase cannot be reached', async () => {
    mocks.getUsers.mockRejectedValue(new Error('network down'));

    await queueTradeOffer();

    await expect(dispatch(vi.fn<typeof fetch>())).rejects.toThrow('network down');
    expect(rows[0]).toMatchObject({ status: 'PENDING', attempts: 0 });
  });

  it('retires the old backlog instead of sending it, placeholder rows included', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(resendOk());
    await queueTradeOffer();
    rows[0].createdAt = new Date('2026-12-15T09:00:00Z');
    rows[0].recipientEmail = buildExternalUserEmail(COACH);
    await queueTradeOffer();

    const result = await dispatch(fetchMock);

    expect(result).toEqual({ checked: 2, sent: 1, failed: 0, skipped: 1 });
    expect(rows.map((row) => row.status)).toEqual(['SKIPPED', 'SENT']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('drops a lineup reminder after an hour, and one the coach has since turned off', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(resendOk());
    await queueTradeOffer();
    await queueTradeOffer();
    for (const row of rows) row.eventType = 'LINEUP_REMINDER';
    rows[0].createdAt = new Date(clock.getTime() - 61 * 60 * 1000);
    mocks.prisma.leagueMember.findFirst.mockResolvedValue({
      notificationSettingsJson: { lineupReminder: false },
    });

    expect(await dispatch(fetchMock)).toEqual({ checked: 2, sent: 0, failed: 0, skipped: 2 });
    expect(rows.map((row) => row.lastError)).toEqual([
      'Too old to send',
      'Lineup reminders turned off',
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the address out of the stored error when Resend quotes it back', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(`Invalid to: ${REAL_ADDRESS}`, { status: 422 }));

    await queueTradeOffer();
    await dispatch(fetchMock);

    expect(rows[0]).toMatchObject({ status: 'FAILED', attempts: 1 });
    expect(rows[0].lastError).toContain('422');
    expect(rows[0].lastError).not.toContain(REAL_ADDRESS);
  });

  const minutesLater = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

  it('waits 15 minutes before trying a failed email again, three tries in all', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => new Response('down', { status: 500 }));
    await queueTradeOffer();

    const triedAt: number[] = [];
    for (let minutes = 0; minutes <= 60; minutes += 5) {
      clock = minutesLater(minutes);
      const before = fetchMock.mock.calls.length;
      await dispatch(fetchMock);
      if (fetchMock.mock.calls.length > before) triedAt.push(minutes);
    }

    expect(triedAt).toEqual([0, 15, 30]);
    expect(rows[0]).toMatchObject({ status: 'FAILED', attempts: 3 });
  });

  it('retries with the same key and the same bytes, so Resend never sends it twice', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockRejectedValueOnce(new Error('timed out'))
      .mockResolvedValueOnce(resendOk());
    await queueTradeOffer();
    await dispatch(fetchMock);
    clock = minutesLater(20);
    await dispatch(fetchMock);

    const [first, second] = fetchMock.mock.calls.map((call) => call[1] as RequestInit);
    expect((first.headers as Record<string, string>)['Idempotency-Key']).toBe(
      'statly-email/delivery-1'
    );
    expect(second.headers).toEqual(first.headers);
    expect(second.body).toBe(first.body);
    expect(rows[0]).toMatchObject({ status: 'SENT', attempts: 2 });
  });

  it('sends a row once when two runs overlap', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => resendOk());
    await queueTradeOffer();

    const results = await Promise.all([dispatch(fetchMock), dispatch(fetchMock)]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(results.map((result) => result.sent).sort()).toEqual([0, 1]);
  });

  it.each([
    ['unsubscribed', () => (memberSettings = { emailNotifications: false })],
    ['left the league', () => (isMember = false)],
  ])('sends nothing to a coach who %s after it was queued', async (_name, change) => {
    const fetchMock = vi.fn<typeof fetch>();
    await queueTradeOffer();
    change();

    expect(await dispatch(fetchMock)).toEqual({ checked: 1, sent: 0, failed: 0, skipped: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(rows[0]).toMatchObject({ status: 'SKIPPED', attempts: 0 });
  });

  it('leaves a sent row alone when the coach unsubscribes during an overlapping run', async () => {
    await queueTradeOffer();
    // A second run sends the row, then the coach unsubscribes, before this run gets to it.
    mocks.getUsers.mockImplementationOnce(async () => {
      Object.assign(rows[0], { status: 'SENT', attempts: 1 });
      memberSettings = { emailNotifications: false };
      return { users: firebaseUsers, notFound: [] };
    });

    expect(await dispatch(vi.fn<typeof fetch>())).toMatchObject({ sent: 0, skipped: 0 });
    expect(rows[0]).toMatchObject({ status: 'SENT', lastError: null });
  });

  it('links the coach to the page with a button, not to the address that unsubscribes', async () => {
    await queueTradeOffer();

    expect(rows[0].textBody).toMatch(/https:\/\/[^ ]+\/unsubscribe\?token=/);
    expect(rows[0].textBody).not.toContain('/api/notifications/unsubscribe');
  });

  it.each([{ emailNotifications: false }, { tradeAlerts: false }])(
    'queues nothing for a coach who opted out with %o',
    async (settings) => {
      memberSettings = settings;

      expect(await queueTradeOffer()).toBe(false);
      expect(rows).toHaveLength(0);
    }
  );
});
