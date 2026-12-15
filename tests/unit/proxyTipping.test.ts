import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';

import { proxy } from '@/proxy';

const originalTradesOnly = process.env.STATLY_TRADES_ONLY;

afterEach(() => {
  if (originalTradesOnly === undefined) delete process.env.STATLY_TRADES_ONLY;
  else process.env.STATLY_TRADES_ONLY = originalTradesOnly;
});

describe('proxy tipping routing', () => {
  it('serves the tipping home page to signed-out visitors', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const response = proxy(new NextRequest('https://fantasy.statly.com.au/tipping'));
    expect(response.headers.get('location')).toBeNull();
  });

  it.each(['/tipping/play', '/tipping/comps', '/tipping/comps/abc'])(
    'sends a signed-out visitor to sign in from %s and back again',
    (path) => {
      delete process.env.STATLY_TRADES_ONLY;
      const response = proxy(new NextRequest(`https://fantasy.statly.com.au${path}`));
      expect(response.status).toBe(307);
      const location = new URL(response.headers.get('location') ?? '');
      expect(location.pathname).toBe('/login');
      expect(location.searchParams.get('next')).toBe(path);
    }
  );

  it('hides tipping on the trades-only site', () => {
    process.env.STATLY_TRADES_ONLY = 'true';
    const page = proxy(new NextRequest('https://statly.com.au/tipping'));
    expect(page.headers.get('x-middleware-rewrite')).toContain('/_trades-only-not-found');
    const api = proxy(new NextRequest('https://statly.com.au/api/tipping/comps'));
    expect(api.status).toBe(404);
  });
});
