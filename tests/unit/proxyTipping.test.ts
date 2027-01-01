import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';

import { SESSION_COOKIE_NAME } from '@/lib/authConstants';
import { routeRequest as proxy } from '@/proxy';

const originalTradesOnly = process.env.STATLY_TRADES_ONLY;

afterEach(() => {
  if (originalTradesOnly === undefined) delete process.env.STATLY_TRADES_ONLY;
  else process.env.STATLY_TRADES_ONLY = originalTradesOnly;
});

describe('proxy tipping routing', () => {
  it('rewrites signed-out requests on tipping.statly.com.au/ to /tipping', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest('https://tipping.statly.com.au/', {
      headers: { host: 'tipping.statly.com.au' },
    });
    const response = proxy(request);
    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('x-middleware-rewrite')).toBe(
      'https://tipping.statly.com.au/tipping'
    );
  });

  it('redirects signed-in requests on tipping.statly.com.au/ to /tipping/hub', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest('https://tipping.statly.com.au/', {
      headers: {
        host: 'tipping.statly.com.au',
        cookie: `${SESSION_COOKIE_NAME}=session-token`,
      },
    });
    const response = proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://tipping.statly.com.au/tipping/hub');
  });

  it('serves the tipping home page to signed-out visitors', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const response = proxy(new NextRequest('https://tipping.statly.com.au/tipping'));
    expect(response.headers.get('location')).toBeNull();
  });

  it.each(['/tipping/hub', '/tipping/play', '/tipping/comps', '/tipping/comps/abc'])(
    'sends a signed-out visitor to sign in from %s and back again',
    (path) => {
      delete process.env.STATLY_TRADES_ONLY;
      const response = proxy(new NextRequest(`https://tipping.statly.com.au${path}`));
      expect(response.status).toBe(307);
      const location = new URL(response.headers.get('location') ?? '');
      expect(location.pathname).toBe('/login');
      expect(location.searchParams.get('next')).toBe(path);
    }
  );

  it.each([
    '/tipping',
    '/tipping/hub',
    '/tipping/play',
    '/tipping/play?season=2027&round=4',
    '/tipping/comps?code=ABCD1234',
    '/tipping/comps/abc?round=7',
  ])('redirects fantasy.statly.com.au%s to tipping.statly.com.au', (path) => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest(`https://fantasy.statly.com.au${path}`, {
      headers: { host: 'fantasy.statly.com.au' },
    });
    const response = proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`https://tipping.statly.com.au${path}`);
  });

  it.each([
    '/players',
    '/players/123?season=2026',
    '/dashboard',
    '/drafts',
    '/drafts/practice',
    '/leagues/abc',
    '/leagues/join?code=XYZ',
    '/waivers',
    '/live-scoring',
    '/matches',
    '/rankings',
    '/fantasy',
    '/move-your-league',
  ])('redirects tipping.statly.com.au%s to fantasy.statly.com.au', (path) => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest(`https://tipping.statly.com.au${path}`, {
      headers: { host: 'tipping.statly.com.au' },
    });
    const response = proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`https://fantasy.statly.com.au${path}`);
  });

  it.each([
    ['tipping.statly.com.au', '/afl'],
    ['tipping.statly.com.au', '/afl/trades?year=2025'],
    ['fantasy.statly.com.au', '/afl'],
    ['fantasy.statly.com.au', '/afl/trades/general-managers'],
  ])('redirects %s%s to statly.com.au', (host, path) => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest(`https://${host}${path}`, {
      headers: { host },
    });
    const response = proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`https://statly.com.au${path}`);
  });

  it('hides tipping on the trades-only site', () => {
    process.env.STATLY_TRADES_ONLY = 'true';
    const page = proxy(new NextRequest('https://statly.com.au/tipping'));
    expect(page.headers.get('x-middleware-rewrite')).toContain('/_trades-only-not-found');
    const api = proxy(new NextRequest('https://statly.com.au/api/tipping/comps'));
    expect(api.status).toBe(404);
  });

  it.each(['tipping.statly.com.au', 'fantasy.statly.com.au'])(
    'sends the AFL fixture on %s to statly.com.au, where it and its scores are public',
    (host) => {
      delete process.env.STATLY_TRADES_ONLY;
      const moved = proxy(
        new NextRequest(`https://${host}/fixture?round=2`, { headers: { host } })
      );
      expect(moved.headers.get('location')).toBe('https://statly.com.au/fixture?round=2');
      for (const path of ['/fixture', '/api/afl-scores']) {
        const served = proxy(
          new NextRequest(`https://statly.com.au${path}`, { headers: { host: 'statly.com.au' } })
        );
        expect(served.status).toBe(200);
        expect(served.headers.get('x-middleware-rewrite')).toBeNull();
      }
    }
  );
});
