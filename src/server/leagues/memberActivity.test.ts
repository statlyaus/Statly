import { afterEach, describe, expect, it, vi } from 'vitest';

import { announceFixtureWithdrawn, announceMemberChange } from './memberActivity';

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

describe('announceFixtureWithdrawn', () => {
  const input = { leagueId: 'league-1', memberId: 'member-1', at };

  it('says a coach left, without the deleted team name, and what happens next', async () => {
    await announceFixtureWithdrawn(input);

    expect(mocks.publish).toHaveBeenCalledWith({
      leagueId: 'league-1',
      eventType: 'MEMBER_LEFT',
      relatedEntityId: `member-1:${at.getTime()}`,
      content:
        'A coach left the league. The fixture has been withdrawn and the league is open to new teams. The commissioner will publish a new one before the draft.',
      context: { change: 'left', memberId: 'member-1' },
    });
  });

  it('does not throw when the post fails', async () => {
    mocks.publish.mockRejectedValue(new Error('database down'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(announceFixtureWithdrawn(input)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
});
