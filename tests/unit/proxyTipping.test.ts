import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';

import { SESSION_COOKIE_NAME } from '@/lib/authConstants';
import { proxy } from '@/proxy';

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

  it('redirects signed-in requests on tipping.statly.com.au/ to /tipping/play', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const request = new NextRequest('https://tipping.statly.com.au/', {
      headers: {
        host: 'tipping.statly.com.au',
        cookie: `${SESSION_COOKIE_NAME}=session-token`,
      },
    });
    const response = proxy(request);
    expect(response.status).toBe(307);
    expect(response.headers.get('location')).toBe('https://tipping.statly.com.au/tipping/play');
  });

  it('serves the tipping home page to signed-out visitors', () => {
    delete process.env.STATLY_TRADES_ONLY;
    const response = proxy(new NextRequest('https://tipping.statly.com.au/tipping'));
    expect(response.headers.get('location')).toBeNull();
  });

  it.each(['/tipping/play', '/tipping/comps', '/tipping/comps/abc'])(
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

  it.each(['/dashboard', '/players', '/drafts/practice', '/leagues/join?code=XYZ'])(
    'redirects tipping.statly.com.au%s to fantasy.statly.com.au',
    (path) => {
      delete process.env.STATLY_TRADES_ONLY;
      const request = new NextRequest(`https://tipping.statly.com.au${path}`, {
        headers: { host: 'tipping.statly.com.au' },
      });
      const response = proxy(request);
      expect(response.status).toBe(307);
      expect(response.headers.get('location')).toBe(`https://fantasy.statly.com.au${path}`);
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
