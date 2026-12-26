import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';

import { SESSION_COOKIE_NAME } from '@/lib/authConstants';
import { routeRequest as proxy } from '@/proxy';

const originalTradesOnly = process.env.STATLY_TRADES_ONLY;

afterEach(() => {
  if (originalTradesOnly === undefined) {
    delete process.env.STATLY_TRADES_ONLY;
  } else {
    process.env.STATLY_TRADES_ONLY = originalTradesOnly;
  }
});

describe('proxy fantasy hostname root routing', () => {
  it('rewrites signed-out requests on fantasy.statly.com.au/ to /fantasy', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest('https://fantasy.statly.com.au/', {
      headers: { host: 'fantasy.statly.com.au' },
    });

    const response = proxy(request);

    expect(response.headers.get('location')).toBeNull();
    expect(response.headers.get('x-middleware-rewrite')).toBe(
      'https://fantasy.statly.com.au/fantasy'
    );
  });

  it('redirects signed-in requests on fantasy.statly.com.au/ to /dashboard', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest('https://fantasy.statly.com.au/', {
      headers: {
        host: 'fantasy.statly.com.au',
        cookie: `${SESSION_COOKIE_NAME}=session-token`,
      },
    });

    const response = proxy(request);

    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://fantasy.statly.com.au/dashboard');
  });

  it('rewrites signed-out requests on statly-fantasy.web.app/ to /fantasy', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest('https://statly-fantasy.web.app/', {
      headers: { 'x-forwarded-host': 'statly-fantasy.web.app' },
    });

    const response = proxy(request);

    expect(response.headers.get('x-middleware-rewrite')).toBe(
      'https://statly-fantasy.web.app/fantasy'
    );
  });

  it('leaves statly.com.au/ and localhost/ on the AFL trades landing page', () => {
    delete process.env.STATLY_TRADES_ONLY;
    for (const url of ['https://statly.com.au/', 'http://localhost:3000/']) {
      const request = new NextRequest(url);
      const response = proxy(request);
      expect(response.headers.get('location')).toBeNull();
      expect(response.headers.get('x-middleware-rewrite')).toBeNull();
    }
  });

  it('returns 404 rewrite for /fantasy when STATLY_TRADES_ONLY=true', () => {
    process.env.STATLY_TRADES_ONLY = 'true';
    const request = new NextRequest('https://statly.com.au/fantasy');
    const response = proxy(request);
    expect(response.headers.get('x-middleware-rewrite')).toBe(
      'https://statly.com.au/_trades-only-not-found'
    );
  });

  it('canonicalizes www.statly.com.au to https://statly.com.au with 308', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest('https://www.statly.com.au/afl/trades?year=2025', {
      headers: { 'x-forwarded-host': 'www.statly.com.au' },
    });
    const response = proxy(request);
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe('https://statly.com.au/afl/trades?year=2025');
  });

  it.each([
    '/fantasy',
    '/dashboard',
    '/leagues/abc',
    '/leagues/join?code=XYZ',
    '/players?season=2026',
    '/login',
    '/register',
    '/account',
  ])('redirects statly.com.au%s to fantasy.statly.com.au when sharing Cloud Run', (path) => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest(`https://statly.com.au${path}`, {
      headers: { 'x-forwarded-host': 'statly.com.au' },
    });
    const response = proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(`https://fantasy.statly.com.au${path}`);
  });

  it('sends the old Trade Centre address on statly.com.au straight to the trades', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const response = proxy(
      new NextRequest('https://statly.com.au/tradecentre', {
        headers: { 'x-forwarded-host': 'statly.com.au' },
      })
    );
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://statly.com.au/afl/trades');
  });

  it('redirects statly.com.au/tipping routes to tipping.statly.com.au when sharing Cloud Run', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest('https://statly.com.au/tipping/comps?code=ABCD1234', {
      headers: { 'x-forwarded-host': 'statly.com.au' },
    });
    const response = proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe(
      'https://tipping.statly.com.au/tipping/comps?code=ABCD1234'
    );
  });

  it('allows public trade/bundle APIs and /api/ping on statly.com.au while returning 404 for fantasy APIs', () => {
    delete process.env.STATLY_TRADES_ONLY;
    for (const allowedPath of [
      '/api/ping',
      '/api/draft-trades?year=2024',
      '/api/admin/afl-trade-story-bundle',
    ]) {
      const res = proxy(
        new NextRequest(`https://statly.com.au${allowedPath}`, {
          headers: { 'x-forwarded-host': 'statly.com.au' },
        })
      );
      expect(res.status).toBe(200);
    }

    for (const blockedPath of ['/api/leagues', '/api/cron/trades', '/api/tipping/comps']) {
      const res = proxy(
        new NextRequest(`https://statly.com.au${blockedPath}`, {
          headers: { 'x-forwarded-host': 'statly.com.au' },
        })
      );
      expect(res.status).toBe(404);
    }
  });
});
