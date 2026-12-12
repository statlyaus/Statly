import { afterEach, describe, expect, it, vi } from 'vitest';

import { announceMemberChange } from './memberActivity';

const mocks = vi.hoisted(() => ({ publish: vi.fn() }));
vi.mock('@/server/leagues/social/socialSystemEvents', () => ({
  publishLeagueSystemMessage: mocks.publish,
}));

afterEach(() => mocks.publish.mockReset());

const at = new Date('2026-12-13T01:00:00.000Z');

describe('announceMemberChange', () => {
  it.each([
    ['joined', 'MEMBER_JOINED', 'Alpha FC joined the league.'],
    ['left', 'MEMBER_LEFT', 'Alpha FC left the league.'],
    ['removed', 'MEMBER_REMOVED', 'Alpha FC was removed from the league.'],
  ] as const)('posts a %s line to league activity', async (change, eventType, content) => {
    await announceMemberChange({
      leagueId: 'league-1',
      memberId: 'member-1',
      teamName: 'Alpha FC',
      change,
      at,
    });

    expect(mocks.publish).toHaveBeenCalledWith({
      leagueId: 'league-1',
      eventType,
      relatedEntityId: `member-1:${at.getTime()}`,
      content,
      context: { change, memberId: 'member-1' },
    });
  });

  it('keeps the membership change when the post fails', async () => {
    mocks.publish.mockRejectedValue(new Error('database down'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(
      announceMemberChange({
        leagueId: 'league-1',
        memberId: 'member-1',
        teamName: 'Alpha FC',
        change: 'joined',
        at,
      })
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
