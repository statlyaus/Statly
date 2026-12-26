import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';

import { publicTradeStoryReads } from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';
import { proxy } from '@/proxy';

import { TRADE_BUNDLE_PAGE_SOURCES, UNCACHED_CONTROL } from '../../config/publicPageCaching.mjs';

/**
 * A page rendered without the trade bundle because it did not load must not be cached. The caching
 * rule in next.config.mjs is on every answer, errors included, and a Cache-Control set by the proxy
 * replaces it (measured on `next start`, HTML and RSC, 2026-12-26). With no header here the rule
 * stands, so a good answer keeps its caching.
 */

const cacheControl = async (path: string, headers: Record<string, string> = {}) =>
  (await proxy(new NextRequest(`https://statly.com.au${path}`, { headers }))).headers.get(
    'cache-control'
  );

describe('caching of the pages that read the trade bundle', () => {
  let status: MockInstance<typeof publicTradeStoryReads.status>;
  beforeEach(() => {
    vi.stubEnv('STATLY_TRADES_ONLY', '');
    status = vi.spyOn(publicTradeStoryReads, 'status');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it.each(TRADE_BUNDLE_PAGE_SOURCES)(
    '%s is not cached while the bundle fails to load',
    async (path) => {
      status.mockResolvedValue('failed');
      expect(await cacheControl(path)).toBe(UNCACHED_CONTROL);
      expect(await cacheControl(`${path}?_rsc=abc`, { RSC: '1' })).toBe(UNCACHED_CONTROL);
    }
  );

  it.each(['ready', 'off'] as const)('leaves the caching rule alone when it is %s', async (now) => {
    status.mockResolvedValue(now);
    for (const path of TRADE_BUNDLE_PAGE_SOURCES) expect(await cacheControl(path)).toBeNull();
  });

  it('does not wait for the bundle on any other address, or on a redirect', async () => {
    for (const path of ['/afl/trades/method', '/privacy', '/afl/trades/trade:1', '/dashboard'])
      expect(await cacheControl(path)).toBeNull();
    expect(status).not.toHaveBeenCalled();
  });

  it('does not hold the Cameron story for a slow bundle, and does not cache it either', async () => {
    vi.useFakeTimers();
    status.mockReturnValue(new Promise(() => {}));
    const answer = cacheControl('/afl/stories/jeremy-cameron');
    // No wait of its own: the page has the whole 3 seconds.
    await vi.advanceTimersByTimeAsync(0);
    expect(await answer).toBe(UNCACHED_CONTROL);
  });
});
