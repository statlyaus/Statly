import { describe, expect, it } from 'vitest';

import { opensOnFirstWaiverQuery } from '@/components/waivers/waiverFirstQuery';

describe('opensOnFirstWaiverQuery', () => {
  it.each([
    [{ tab: 'waivers' }, true],
    [{ tab: 'waivers', playerId: 'p1' }, true],
    [{ tab: 'waivers', playerId: ['p1', 'p2'] }, false],
    [{ tab: 'waivers', position: 'RUC' }, false],
    [{ tab: 'waivers', playersSearch: 'daicos' }, false],
    [{ tab: 'waivers', playersSort: 'name' }, false],
  ])('%o -> %s', (address, expected) => {
    expect(opensOnFirstWaiverQuery(address)).toBe(expected);
  });
});
