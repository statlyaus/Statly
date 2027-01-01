import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  findThread: vi.fn(),
  findMember: vi.fn(),
  findManagers: vi.fn(),
  createMany: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  prisma: {
    leagueTradeThread: { findFirst: mocks.findThread },
    leagueMember: { findFirst: mocks.findMember, findMany: mocks.findManagers },
    notificationDelivery: { createMany: mocks.createMany, findMany: async () => [] },
    pushDevice: { findMany: async () => [] },
  },
}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminAuth: {}, firebaseAdminIsDisabled: () => true }));

import { isEmailEnabledForSettings } from './emailPreferences';
import { notifyTradeOutcome } from './fantasyEmailEvents';

const OFFERED_BY = { userId: 'user-hawks', teamName: 'Hawks Nest' };
const OFFERED_TO = { userId: 'user-cats', teamName: 'Cats Pyjamas' };

/** The queued emails, as recipient and words. */
function queued() {
  return mocks.createMany.mock.calls.map(([{ data }]) => ({
    to: data[0].userId,
    key: data[0].eventKey,
    subject: data[0].subject,
    text: data[0].textBody as string,
  }));
}

const notify = (status: string, action: string | null, actorUserId: string | null) =>
  notifyTradeOutcome({
    leagueId: 'league-1',
    tradeId: 'trade-1',
    status,
    version: 4,
    action,
    actorUserId,
  });

describe('notifyTradeOutcome', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('NOTIFICATION_UNSUBSCRIBE_SECRET', 'test-secret');
    mocks.findThread.mockResolvedValue({
      league: {
        name: 'Sunday Footy',
        ownerId: 'user-commissioner',
        settings: { timeZone: 'Australia/Melbourne' },
      },
      reviewEndsAt: new Date('2027-01-02T08:30:00.000Z'),
      memberOne: OFFERED_BY,
      memberTwo: OFFERED_TO,
    });
    mocks.findMember.mockResolvedValue({ notificationSettingsJson: null });
    mocks.findManagers.mockResolvedValue([]);
  });

  it('says nothing when a veto vote leaves the trade under review', async () => {
    await notify('PENDING_VETO_REVIEW', 'veto', 'user-voter');
    expect(mocks.createMany).not.toHaveBeenCalled();
  });

  it('tells both teams once the vetoes are enough', async () => {
    await notify('VETOED', 'veto', 'user-voter');
    expect(queued().map(({ to }) => to)).toEqual([OFFERED_BY.userId, OFFERED_TO.userId]);
    expect(queued()[0].subject).toBe('Your trade was vetoed in Sunday Footy');
  });

  it.each([
    ['accept', OFFERED_TO.userId, 1],
    ['approve', 'user-commissioner', 2],
    ['decline', OFFERED_TO.userId, 1],
  ])('never says %s worked when the trade fell through', async (action, actor, emails) => {
    await notify('INVALIDATED', action, actor);
    expect(queued()).toHaveLength(emails);
    for (const email of queued()) {
      expect(email.subject).toBe('Your trade fell through in Sunday Footy');
      expect(email.text).toContain('No players moved.');
      expect(email.text).not.toMatch(/accepted|approved/);
    }
  });

  it('says an offer expired when the accept came too late', async () => {
    await notify('EXPIRED', 'accept', OFFERED_TO.userId);
    expect(queued()).toEqual([
      expect.objectContaining({
        to: OFFERED_BY.userId,
        subject: 'Your trade offer expired in Sunday Footy',
      }),
    ]);
  });

  it.each([
    ['COMPLETED', 'the players have swapped teams'],
    ['PENDING_ADMIN_REVIEW', 'The commissioner has to approve it'],
    ['PENDING_VETO_REVIEW', 'can vote to veto it'],
  ])('says what happens next after an accept that ends %s', async (status, words) => {
    await notify(status, 'accept', OFFERED_TO.userId);
    expect(queued()).toHaveLength(1);
    expect(queued()[0].subject).toBe('Cats Pyjamas accepted your trade in Sunday Footy');
    expect(queued()[0].text).toContain(words);
  });

  it('tells the commissioner an accepted trade waits for them, and when it goes through', async () => {
    mocks.findManagers.mockResolvedValue([
      { userId: 'user-commissioner', isCoCommissioner: false, isActive: true, status: 'ACTIVE' },
      { userId: 'user-left', isCoCommissioner: true, isActive: false, status: 'LEFT' },
    ]);
    await notify('PENDING_ADMIN_REVIEW', 'accept', OFFERED_TO.userId);

    expect(queued().map(({ to }) => to)).toEqual([OFFERED_BY.userId, 'user-commissioner']);
    expect(queued()[1]).toMatchObject({
      key: 'trade:trade-1:v4:review:user-commissioner',
      subject: 'A trade needs your decision in Sunday Footy',
    });
    expect(queued()[1].text).toContain(
      'Hawks Nest and Cats Pyjamas agreed to a trade. Approve or reject it by Saturday 2 January at 7:30 pm AEDT. If you do neither, it goes through.'
    );
    expect(queued()[1].text).toContain('/leagues/league-1?tab=trades&tradeId=trade-1');
  });

  it('tells the other coach when an offer is withdrawn', async () => {
    await notify('WITHDRAWN', 'withdraw', OFFERED_BY.userId);
    expect(queued()).toEqual([
      expect.objectContaining({
        to: OFFERED_TO.userId,
        subject: 'Hawks Nest withdrew their trade offer in Sunday Footy',
      }),
    ]);
  });

  it.each(['COMPLETED', 'VETOED', 'EXPIRED', 'INVALIDATED'])(
    'emails both teams when the scheduled run ends a trade %s',
    async (status) => {
      await notify(status, null, null);
      expect(queued().map(({ to }) => to)).toEqual([OFFERED_BY.userId, OFFERED_TO.userId]);
    }
  );

  it('keys each email to the trade version it reports, so a repeated request adds none', async () => {
    await notify('DECLINED', 'decline', OFFERED_TO.userId);
    await notify('DECLINED', 'decline', OFFERED_TO.userId);
    expect(new Set(queued().map(({ key }) => key))).toEqual(
      new Set(['trade:trade-1:v4:user-hawks'])
    );
  });
});

describe('isEmailEnabledForSettings', () => {
  it('defaults to enabled when no notification settings are stored', () => {
    expect(isEmailEnabledForSettings(null, 'tradeAlerts')).toBe(true);
    expect(isEmailEnabledForSettings(undefined, 'waiverAlerts')).toBe(true);
    expect(isEmailEnabledForSettings({}, 'draftReminder')).toBe(true);
  });

  it('respects global emailNotifications opt-out', () => {
    expect(isEmailEnabledForSettings({ emailNotifications: false }, 'tradeAlerts')).toBe(false);
    expect(
      isEmailEnabledForSettings({ emailNotifications: false, tradeAlerts: true }, 'tradeAlerts')
    ).toBe(false);
  });

  it('respects per-category preference opt-out', () => {
    expect(isEmailEnabledForSettings({ tradeAlerts: false }, 'tradeAlerts')).toBe(false);
    expect(isEmailEnabledForSettings({ tradeAlerts: false }, 'waiverAlerts')).toBe(true);
  });
});
