import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server';

const { adminAuth } = vi.hoisted(() => ({
  adminAuth: {
    verifyIdToken: vi.fn(),
    createSessionCookie: vi.fn(),
  },
}));

vi.mock('@/lib/firebaseAdmin', () => ({ adminAuth }));

import { DELETE } from '@/app/api/auth/session/route';
import { isSameOriginRequest } from '@/lib/requestOrigin';
import { config as proxyConfig, routeRequest as proxy } from '@/proxy';

const originalAppOrigin = process.env.NEXT_PUBLIC_APP_ORIGIN;
const originalAppUrl = process.env.APP_URL;

describe('session request security', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    delete process.env.NEXT_PUBLIC_APP_ORIGIN;
    delete process.env.APP_URL;
    adminAuth.verifyIdToken.mockResolvedValue({ uid: 'user-1' });
    adminAuth.createSessionCookie.mockResolvedValue('session-cookie');
  });

  afterEach(() => {
    restoreEnvironmentVariable('NEXT_PUBLIC_APP_ORIGIN', originalAppOrigin);
    restoreEnvironmentVariable('APP_URL', originalAppUrl);
  });

  it('allows an exact request origin and rejects prefix lookalikes', () => {
    expect(
      isSameOriginRequest(
        new Request('https://statly.test/api/auth/session', {
          headers: { origin: 'https://statly.test' },
        })
      )
    ).toBe(true);

    expect(
      isSameOriginRequest(
        new Request('https://statly.test/api/auth/session', {
          headers: { origin: 'https://statly.test.evil.example' },
        })
      )
    ).toBe(false);
  });

  it('allows an explicitly configured public origin behind a proxy', () => {
    process.env.NEXT_PUBLIC_APP_ORIGIN = 'https://app.statly.com/path';

    expect(
      isSameOriginRequest(
        new Request('http://internal:3000/api/auth/session', {
          headers: { origin: 'https://app.statly.com' },
        })
      )
    ).toBe(true);
  });

  it('allows the Tipping hostname, which the Fantasy service also answers', () => {
    process.env.NEXT_PUBLIC_APP_ORIGIN = 'https://fantasy.statly.com.au';
    const from = (origin: string) =>
      isSameOriginRequest(
        new Request('http://0.0.0.0:8080/api/account', { method: 'PATCH', headers: { origin } })
      );

    expect(from('https://tipping.statly.com.au')).toBe(true);
    expect(from('https://fantasy.statly.com.au')).toBe(true);
    expect(from('https://tipping.statly.com.au.evil.example')).toBe(false);
    expect(from('http://tipping.statly.com.au')).toBe(false);
  });

  it('allows same-origin API preflights without reflecting untrusted origins', () => {
    const allowedResponse = proxy(
      new NextRequest('https://statly.test/api/leagues', {
        method: 'OPTIONS',
        headers: { origin: 'https://statly.test' },
      })
    );
    const rejectedResponse = proxy(
      new NextRequest('https://statly.test/api/leagues', {
        method: 'OPTIONS',
        headers: { origin: 'https://attacker.example' },
      })
    );

    expect(allowedResponse.status).toBe(204);
    expect(allowedResponse.headers.get('access-control-allow-origin')).toBe('https://statly.test');
    expect(rejectedResponse.status).toBe(403);
    expect(rejectedResponse.headers.has('access-control-allow-origin')).toBe(false);
  });

  it('no longer mints session cookies: the route only clears one', async () => {
    const route = await import('@/app/api/auth/session/route');
    expect('POST' in route).toBe(false);
  });

  it('clears the session for a same-origin request and refuses a cross-origin one', async () => {
    const deleteResponse = await DELETE(
      new Request('https://statly.test/api/auth/session', {
        method: 'DELETE',
        headers: { origin: 'https://statly.test' },
      })
    );
    const crossOrigin = await DELETE(
      new Request('https://statly.test/api/auth/session', {
        method: 'DELETE',
        headers: { origin: 'https://attacker.example' },
      })
    );

    expect(deleteResponse.status).toBe(200);
    expect(deleteResponse.headers.get('set-cookie')).toContain('statly_session=');
    expect(crossOrigin.status).toBe(403);
  });

  it('requires server-verified identity at both authenticated layout boundaries', () => {
    for (const path of ['src/app/(app)/layout.tsx', 'src/app/dashboard/page.tsx']) {
      const source = readFileSync(join(process.cwd(), path), 'utf8');
      const verificationIndex = source.indexOf('await getAuthenticatedUserIdFromServerContext()');
      const redirectIndex = source.indexOf('redirect(');
      const renderIndex = source.indexOf('return (');

      expect(verificationIndex).toBeGreaterThan(-1);
      expect(redirectIndex).toBeGreaterThan(verificationIndex);
      expect(renderIndex).toBeGreaterThan(redirectIndex);
    }
  });

  it('preserves a protected deep link and query when redirecting to login', () => {
    const response = proxy(
      new NextRequest('https://statly.test/leagues/league-1/social?view=board&post=post-1')
    );
    const redirectUrl = new URL(response.headers.get('location')!);

    expect(response.status).toBe(307);
    expect(redirectUrl.pathname).toBe('/login');
    expect(redirectUrl.searchParams.get('next')).toBe(
      '/leagues/league-1/social?view=board&post=post-1'
    );
  });

  it.each(['/players', '/rankings', '/players/player-1', '/account', '/drafts/draft-1'])(
    'turns a signed-out visitor away from %s before the page is built',
    (path) => {
      const response = proxy(new NextRequest(`https://statly.test${path}?season=2025`));
      const redirectUrl = new URL(response.headers.get('location')!);

      expect(response.status).toBe(307);
      expect(redirectUrl.pathname).toBe('/login');
      expect(redirectUrl.searchParams.get('next')).toBe(`${path}?season=2025`);
    }
  );

  it.each([
    '/help',
    '/leagues/join?code=ABCD2345',
    '/drafts/practice?season=2025',
    '/fantasy',
    '/move-your-league',
  ])('still shows %s to a signed-out visitor', (path) => {
    const response = proxy(new NextRequest(`https://statly.test${path}`));

    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('covers every page under the app layout, so none is built for a signed-out visitor', () => {
    const sections = readdirSync(join(process.cwd(), 'src/app/(app)'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && entry.name !== 'help')
      .map(({ name }) => name);

    expect(sections.length).toBeGreaterThan(10);
    for (const section of sections) {
      const response = proxy(new NextRequest(`https://statly.test/${section}`));
      expect(response.headers.get('location'), section).toContain('/login?next=');
    }
  });

  it('leaves a request with no credential to the layout under local development sign-in', () => {
    vi.stubEnv('STATLY_ENABLE_DEV_AUTH', 'true');
    vi.stubEnv('NEXT_PUBLIC_STATLY_ENABLE_DEV_AUTH', 'true');
    const response = proxy(new NextRequest('https://statly.test/players'));
    vi.unstubAllEnvs();

    expect(response.headers.get('x-middleware-next')).toBe('1');
  });

  it('passes a token-transported protected navigation to the server verification boundary', () => {
    const response = proxy(
      new NextRequest('https://statly.test/dashboard?view=overview', {
        headers: { authorization: 'Bearer current-firebase-token' },
      })
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('x-middleware-next')).toBe('1');
    expect(response.headers.get('x-middleware-request-x-statly-request-path')).toBe(
      '/dashboard?view=overview'
    );
  });

  it('carries the original request into the invalid-session server guard', () => {
    const proxySource = readFileSync(join(process.cwd(), 'src/proxy.ts'), 'utf8');
    const layoutSource = readFileSync(join(process.cwd(), 'src/app/(app)/layout.tsx'), 'utf8');

    expect(proxySource).toContain(
      "requestHeaders.set('x-statly-request-path', `${pathname}${request.nextUrl.search}`)"
    );
    expect(layoutSource).toContain(".get('x-statly-request-path')");
    expect(layoutSource).toContain('encodeURIComponent(safeRequestPath)');
  });

  it('keeps framework-internal requests outside the application proxy', () => {
    expect(
      unstable_doesMiddlewareMatch({ config: proxyConfig, url: '/_next/static/chunks/app.js' })
    ).toBe(false);
    expect(unstable_doesMiddlewareMatch({ config: proxyConfig, url: '/favicon.ico' })).toBe(false);
    expect(unstable_doesMiddlewareMatch({ config: proxyConfig, url: '/dashboard' })).toBe(true);
    expect(unstable_doesMiddlewareMatch({ config: proxyConfig, url: '/api/leagues' })).toBe(true);
  });
});

function restoreEnvironmentVariable(name: string, value: string | undefined): void {
  if (value === undefined) {
    delete process.env[name];
    return;
  }

  process.env[name] = value;
}
