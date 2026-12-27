import { describe, expect, it } from 'vitest';
import { stableStringify } from './stableStringify';

describe('stableStringify', () => {
  it('serializes nested objects deterministically regardless of key order', () => {
    expect(stableStringify({ b: 2, a: { d: 4, c: 3 } })).toBe(
      stableStringify({ a: { c: 3, d: 4 }, b: 2 })
    );
    expect(stableStringify([{ z: 1, a: 2 }, null, 'ok'])).toBe('[{"a":2,"z":1},null,"ok"]');
  });
});
