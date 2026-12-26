import { describe, expect, it, vi } from 'vitest';

import { sharedFixture } from '../testUtils/sharedFixture';

describe('sharedFixture', () => {
  it('builds once and freezes everything, including children of an already frozen object', async () => {
    const bytes = new Uint8Array([1]);
    const build = vi.fn(async () => ({ outer: Object.freeze({ rows: [{ id: 1 }] }), bytes }));
    const fixture = sharedFixture(build);

    const first = await fixture();
    expect(await fixture()).toBe(first);
    expect(build).toHaveBeenCalledTimes(1);
    expect(() => first.outer.rows.push({ id: 2 })).toThrow(TypeError);
    expect(() => (first.outer.rows[0]!.id = 2)).toThrow(TypeError);
    expect(first.bytes).toBe(bytes);
  });
});
