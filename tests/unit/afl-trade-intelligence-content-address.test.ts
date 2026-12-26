import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  canonicalizeAflTradeJson,
  createAflTradeContentAddress,
} from '@/server/aflTradeIntelligence/artifacts/contentAddress';

// Stored artifacts are addressed by the hash of this exact text, so a change to any byte of it would
// orphan every one of them.
describe('canonical JSON', () => {
  it.each<[string, unknown, string]>([
    [
      'sorts keys by code unit at every depth',
      { b: 1, a: { d: [], c: {} } },
      '{"a":{"c":{},"d":[]},"b":1}',
    ],
    [
      'sorts number-like keys as text',
      { 2: 'b', 10: 'a', B: 1, a: 2 },
      '{"10":"a","2":"b","B":1,"a":2}',
    ],
    ['sorts surrogates before U+FFFF', { '\uffff': 1, '😀': 2 }, '{"😀":2,"\uffff":1}'],
    ['keeps array order', [3, null, true, false, 'x'], '[3,null,true,false,"x"]'],
    [
      'writes numbers as JSON does',
      [-0, 1e21, 1e-7, 0.1 + 0.2],
      '[0,1e+21,1e-7,0.30000000000000004]',
    ],
    ['escapes text and keys', { 'a"\n': '\\\u0000\ud800' }, '{"a\\"\\n":"\\\\\\u0000\\ud800"}'],
    [
      'accepts an object with no prototype',
      Object.assign(Object.create(null), { a: 1 }),
      '{"a":1}',
    ],
  ])('%s', (_name, value, expected) => {
    expect(canonicalizeAflTradeJson(value)).toBe(expected);
    // The second pass reads quoted keys from memory.
    expect(canonicalizeAflTradeJson(value)).toBe(expected);
  });

  it('allows an object to appear twice but not inside itself', () => {
    const shared = { a: 1 };
    expect(canonicalizeAflTradeJson([shared, { shared }])).toBe('[{"a":1},{"shared":{"a":1}}]');

    const loop: Record<string, unknown> = {};
    loop.list = [loop];
    expect(() => canonicalizeAflTradeJson(loop)).toThrow('does not accept cycles');
  });

  it.each<[string, unknown, string]>([
    ['undefined', { a: undefined }, 'does not accept undefined'],
    ['a bigint', [1n], 'does not accept undefined, bigint'],
    ['NaN', NaN, 'non-finite numbers'],
    ['a sparse array', [undefined, , 1], 'sparse arrays'], // eslint-disable-line no-sparse-arrays
    ['a Date', { at: new Date(0) }, 'only arrays and plain objects'],
  ])('refuses %s', (_name, value, message) => {
    expect(() => canonicalizeAflTradeJson(value)).toThrow(message);
  });

  it('addresses content by the SHA-256 of its UTF-8 canonical text', () => {
    const digest = createHash('sha256').update('{"a":"é😀"}', 'utf8').digest('hex');
    expect(createAflTradeContentAddress('trade', { a: 'é😀' })).toBe(`trade:${digest}`);
  });
});
