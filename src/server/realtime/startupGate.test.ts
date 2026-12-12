import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ loggerWarn: vi.fn() }));

vi.mock('@/lib/logger', () => ({ logger: { warn: mocks.loggerWarn } }));

import { waitForStartupStep } from './startupGate';

describe('waitForStartupStep', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.loggerWarn.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits until the step is ready', async () => {
    let finish!: () => void;
    const step = new Promise<void>((resolve) => {
      finish = resolve;
    });
    let settled = false;
    const waiting = waitForStartupStep('draft subscription', step, 1_000).then((outcome) => {
      settled = true;
      return outcome;
    });

    await vi.advanceTimersByTimeAsync(500);
    expect(settled).toBe(false);

    finish();
    await expect(waiting).resolves.toBe('ready');
    expect(mocks.loggerWarn).not.toHaveBeenCalled();
  });

  it('gives up after the timeout so startup never hangs', async () => {
    const waiting = waitForStartupStep('draft subscription', new Promise<void>(() => {}), 1_000);

    await vi.advanceTimersByTimeAsync(1_000);

    await expect(waiting).resolves.toBe('timed-out');
    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      expect.stringContaining('draft subscription'),
      expect.objectContaining({ timeoutMs: 1_000 })
    );
  });

  it('carries on when the step fails', async () => {
    const waiting = waitForStartupStep(
      'draft subscription',
      Promise.reject(new Error('redis refused')),
      1_000
    );

    await expect(waiting).resolves.toBe('failed');
    expect(mocks.loggerWarn).toHaveBeenCalledWith(
      expect.stringContaining('draft subscription'),
      expect.objectContaining({ error: 'redis refused' })
    );
    expect(vi.getTimerCount()).toBe(0);
  });
});
