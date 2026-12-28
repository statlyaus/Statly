import { describe, expect, it } from 'vitest';

import {
  isNavActive,
  primaryNavigationItems,
  publicNavigationItems,
  toolsNavigationItem,
} from './navigationConfig';

const everyHref = [
  ...new Set(
    [
      ...publicNavigationItems,
      ...primaryNavigationItems,
      ...(toolsNavigationItem.submenu ?? []),
    ].map((item) => item.href)
  ),
];

describe('isNavActive', () => {
  it.each(everyHref)('marks %s current on its own page only among the menu items', (href) => {
    expect(everyHref.filter((other) => isNavActive(href, other))).toEqual([href]);
  });

  it.each(everyHref.filter((href) => href !== '/dashboard'))(
    'keeps %s current on the pages below it',
    (href) => {
      expect(everyHref.filter((other) => isNavActive(`${href}/a/b`, other))).toEqual([href]);
    }
  );

  it.each([
    ['/', '/dashboard', true],
    ['/dashboard/old', '/dashboard', false],
    ['/rosters', '/team-analytics', true],
    ['/rosters/team-1', '/team-analytics', true],
    ['/leagues/league-1', '/dashboard', false],
    ['/player-rankings', '/players', false],
    ['/player-rankings', '/rankings', false],
    [null, '/dashboard', false],
    [undefined, '/players', false],
  ])('on %s, %s is %s', (pathname, href, expected) => {
    expect(isNavActive(pathname, href)).toBe(expected);
  });
});
