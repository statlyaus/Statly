import type { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES } from '@/types/social';

/** What a coach's team settings save stores and sends back; the mobile app reads this response. */
const db = vi.hoisted(() => {
  const state = { settings: null as Record<string, unknown> | null };
  const member = () => ({
    id: 'member-1',
    leagueId: 'league-1',
    userId: 'user-1',
    role: 'MANAGER',
    teamName: 'Team',
    notificationSettingsJson: state.settings,
    joinedAt: new Date('2026-06-01T00:00:00.000Z'),
  });
  const leagueMember = {
    findUniqueOrThrow: async () => member(),
    update: async ({ data }: { data: { notificationSettingsJson?: Record<string, unknown> } }) => {
      if (data.notificationSettingsJson) state.settings = data.notificationSettingsJson;
      return member();
    },
  };
  const prisma = {
    league: { findUnique: async () => ({ ownerId: 'user-9' }) },
    leagueMember,
    $transaction: (run: (tx: unknown) => unknown) =>
      run({ leagueMember, $queryRaw: async () => [] }),
  };
  return { state, prisma };
});

vi.mock('@/lib/prisma', () => ({ prisma: db.prisma }));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserId: async () => 'user-1' }));
vi.mock('@/server/leagues/membership', () => ({
  getLeagueMembershipAccess: async () => ({ memberId: 'member-1' }),
}));
vi.mock('@/server/leagues/memberCommands', () => ({ updateLeagueMember: vi.fn() }));

import { PATCH } from '@/app/api/leagues/[id]/members/me/route';

const save = (notificationSettings: unknown) =>
  PATCH(
    new Request('https://statly.test/api/leagues/league-1/members/me', {
      method: 'PATCH',
      body: JSON.stringify({ notificationSettings }),
    }) as NextRequest,
    { params: Promise.resolve({ id: 'league-1' }) }
  );

const on = { tradePush: true, waiverPush: true, draftReminder: true, scoringAlerts: true };
const social = DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES;

describe('saving notification settings from team settings', () => {
  beforeEach(() => {
    db.state.settings = null;
  });

  it.each([
    ['turns on league switches that are missing or not a boolean', { tradePush: 'no' }, on],
    ['keeps a switch turned off', { waiverPush: false }, { ...on, waiverPush: false }],
    [
      'returns lineup reminders and emails only once they are set',
      { lineupReminder: false, emailNotifications: true },
      { ...on, lineupReminder: false, emailNotifications: true },
    ],
  ])('%s', async (_, sent, expected) => {
    const body = await (await save(sent)).json();
    expect(body.data.member.notificationSettings).toEqual({ ...expected, social });
    expect(db.state.settings).toEqual({ ...expected, social });
  });

  it('fills in missing chat switches, and leaves stored ones alone when none are sent', async () => {
    const chosen = { ...social, boardPosts: true, mentions: false };
    await save({ social: { boardPosts: true, mentions: false, chatInApp: 'yes', other: true } });
    expect(db.state.settings).toEqual({ ...on, social: chosen });

    await save({ tradePush: false });
    expect(db.state.settings).toEqual({ ...on, tradePush: false, social: chosen });
  });

  it('refuses settings that are not an object', async () => {
    const response = await save([]);
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'Notification settings are invalid' });
  });
});
