import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it } from 'vitest';

import { SESSION_COOKIE_NAME } from '@/lib/authConstants';
import { proxy } from '@/proxy';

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
});
