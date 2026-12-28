import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES } from '@/types/social';

/** One member row, with the row lock PostgreSQL takes: a transaction that asks for it waits its turn. */
const db = vi.hoisted(() => {
  const state = { settings: {} as Record<string, unknown> | null, lock: Promise.resolve() };
  const read = async () => ({ id: 'member-1', notificationSettingsJson: state.settings });
  const leagueMember = {
    findFirst: read,
    findUniqueOrThrow: read,
    update: async ({ data }: { data: { notificationSettingsJson: Record<string, unknown> } }) => {
      await Promise.resolve();
      state.settings = data.notificationSettingsJson;
    },
  };
  const $transaction = async (run: (tx: unknown) => Promise<unknown>) => {
    let release = () => {};
    const $queryRaw = async () => {
      const held = state.lock;
      state.lock = new Promise((resolve) => (release = resolve));
      await held;
    };
    try {
      return await run({ leagueMember, $queryRaw });
    } finally {
      release();
    }
  };
  return { state, prisma: { leagueMember, $transaction } };
});

vi.mock('@/lib/prisma', () => ({ prisma: db.prisma }));
vi.mock('./socialAccess', () => ({
  requireLeagueSocialAccess: vi.fn().mockResolvedValue({ memberId: 'member-1' }),
}));

import { updateNotificationSettings } from '../notificationSettings';

import { updateSocialPreferences } from './socialCommands';

const switches = { ...DEFAULT_SOCIAL_NOTIFICATION_PREFERENCES, boardPosts: true };

describe('saving the chat switches', () => {
  beforeEach(() => {
    db.state.settings = { tradePush: false, social: { boardPosts: false } };
  });

  it('replaces the chat switches, keeps the other settings and returns what was saved', async () => {
    await expect(updateSocialPreferences('league-1', 'user-1', switches)).resolves.toEqual(
      switches
    );
    expect(db.state.settings).toEqual({ tradePush: false, social: switches });
  });

  it('keeps an email unsubscribe that lands at the same time', async () => {
    await Promise.all([
      updateSocialPreferences('league-1', 'user-1', switches),
      updateNotificationSettings('member-1', (stored) => ({
        ...stored,
        emailNotifications: false,
      })),
    ]);
    expect(db.state.settings).toEqual({
      tradePush: false,
      emailNotifications: false,
      social: switches,
    });
  });
});
