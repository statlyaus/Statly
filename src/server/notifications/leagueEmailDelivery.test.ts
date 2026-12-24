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

vi.mock('server-only', () => ({}));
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
  const isDue = (row: NotificationDelivery) =>
    row.status === 'PENDING' || (row.status === 'FAILED' && row.attempts < 3);
  mocks.prisma.notificationDelivery.findMany.mockImplementation(async () => rows.filter(isDue));
  mocks.prisma.notificationDelivery.updateMany.mockImplementation(
    async ({ where, data }: { where: { createdAt: { lt: Date } }; data: object }) => {
      const stale = rows.filter((row) => isDue(row) && row.createdAt < where.createdAt.lt);
      stale.forEach((row) => Object.assign(row, data));
      return { count: stale.length };
    }
  );
  mocks.prisma.notificationDelivery.update.mockImplementation(
    async ({ where, data }: { where: { id: string }; data: object }) =>
      Object.assign(rows.find((row) => row.id === where.id) as object, data)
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
    now: NOW,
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
    firebaseUsers = [{ uid: COACH, email: REAL_ADDRESS, emailVerified: true, disabled: false }];
    mocks.firebaseAdminIsDisabled.mockReturnValue(false);
    // The User row only ever holds the placeholder; Firebase Authentication holds the real address.
    mocks.prisma.leagueMember.findFirst.mockImplementation(
      async ({ where }: { where: { userId: string } }) => ({
        notificationSettingsJson: memberSettings,
        user: { email: buildExternalUserEmail(where.userId) },
      })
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

  it.each([{ emailNotifications: false }, { tradeAlerts: false }])(
    'queues nothing for a coach who opted out with %o',
    async (settings) => {
      memberSettings = settings;

      expect(await queueTradeOffer()).toBe(false);
      expect(rows).toHaveLength(0);
    }
  );
});
