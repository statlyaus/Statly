import { describe, expect, it } from 'vitest';

import {
  formatWatchlistNote,
  getWatchlistTagMeta,
  isAvoidWatchlistNote,
  parseWatchlistNote,
} from './watchlistNotes';

describe('watchlistNotes', () => {
  it('round-trips structured tier and avoid tags with private free-text notes', () => {
    const encoded = formatWatchlistNote('TIER_1', '78% CBA after R15, target Round 3');
    expect(encoded).toBe('[Tier 1] 78% CBA after R15, target Round 3');

    expect(parseWatchlistNote(encoded)).toEqual({
      tag: 'TIER_1',
      text: '78% CBA after R15, target Round 3',
    });

    const avoidOnly = formatWatchlistNote('AVOID', '   ');
    expect(avoidOnly).toBe('[Avoid]');
    expect(parseWatchlistNote(avoidOnly)).toEqual({ tag: 'AVOID', text: '' });
    expect(isAvoidWatchlistNote(avoidOnly)).toBe(true);
    expect(isAvoidWatchlistNote(encoded)).toBe(false);
  });

  it('preserves plain legacy notes without tags and collapses whitespace', () => {
    expect(parseWatchlistNote('Great late-round breakout')).toEqual({
      tag: null,
      text: 'Great late-round breakout',
    });
    expect(parseWatchlistNote('[Sleeper]   Moving into centre bounces  ')).toEqual({
      tag: 'SLEEPER',
      text: 'Moving into centre bounces',
    });
    expect(formatWatchlistNote(null, '   ')).toBe('');
    expect(getWatchlistTagMeta('AVOID').label).toBe('Avoid');
    expect(getWatchlistTagMeta('SLEEPER').label).toBe('Sleeper');
  });
});
