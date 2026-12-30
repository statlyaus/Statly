import { describe, expect, it, vi } from 'vitest';

const realSetInterval = globalThis.setInterval;

// The two tests run in order: the first leaves a mess, the second checks the shared cleanup in
// tests/setup/unit.setup.ts cleared it.
describe('the shared cleanup after each unit test', () => {
  it('runs after a test that spies on a fake timer', () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'setInterval');
    expect(globalThis.setInterval).not.toBe(realSetInterval);
  });

  it('gives the next test the real timer, not the fake one the spy replaced', () => {
    expect(globalThis.setInterval).toBe(realSetInterval);
  });
});
