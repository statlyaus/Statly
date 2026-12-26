import { pushPermission, pushTarget } from './pushModel';

describe('pushTarget', () => {
  it('opens the pages the server sends, in their league', () => {
    expect(pushTarget({ path: '/trades/clx_9-a', leagueId: 'l1' })).toEqual({
      path: '/trades/clx_9-a',
      leagueId: 'l1',
    });
    for (const path of ['/chat/league', '/chat/c1', '/chat/posts/p1', '/draft/d1']) {
      expect(pushTarget({ path })?.path).toBe(path);
    }
    expect(pushTarget({ path: '/waivers' })).toEqual({ path: '/waivers', leagueId: null });
  });

  it.each([
    undefined,
    {},
    { path: 7 },
    { path: 'https://example.com/trades' },
    { path: '//example.com' },
    { path: '/account/delete' },
    { path: '/trades/../account/delete' },
    { path: '/draft/a?next=/account' },
  ])('goes nowhere for %j', (data) => {
    expect(pushTarget(data)).toBeNull();
  });
});

it('stops asking once the system will not show its question', () => {
  expect(pushPermission({ granted: true, canAskAgain: true })).toBe('on');
  expect(pushPermission({ granted: false, canAskAgain: true })).toBe('ask');
  expect(pushPermission({ granted: false, canAskAgain: false })).toBe('blocked');
});
