import { NextResponse, type NextRequest } from 'next/server';

import { TRADE_BUNDLE_PAGE_SOURCES, UNCACHED_CONTROL } from '../config/publicPageCaching.mjs';
import { SESSION_COOKIE_NAME } from '@/lib/authConstants';
import {
  DEVELOPMENT_AUTH_COOKIE,
  DEVELOPMENT_AUTH_USER_ID,
  isServerDevelopmentAuthEnabled,
} from '@/lib/devAuth';
import { isPublicAppPage } from '@/lib/publicAppPages';
import { isSameOriginRequest } from '@/lib/requestOrigin';
import {
  STATLY_FANTASY_ORIGIN,
  STATLY_PUBLIC_ORIGIN,
  STATLY_TIPPING_ORIGIN,
} from '@/lib/statlyOrigins';
import { isServedInTradesOnlyMode, isTradesOnlyMode } from '@/lib/tradesOnlyMode';

function getBearerToken(request: NextRequest): string | null {
  const authorization = request.headers.get('authorization');
  const match = authorization?.trim().match(/^Bearer\s+(\S+)$/i);
  return match?.[1] ?? null;
}

function hasOptimisticSession(request: NextRequest): boolean {
  const hasBearerToken = Boolean(getBearerToken(request));
  const hasLegacySession = Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  const hasDevelopmentSession =
    isServerDevelopmentAuthEnabled() &&
    request.cookies.get(DEVELOPMENT_AUTH_COOKIE)?.value === DEVELOPMENT_AUTH_USER_ID;
  return hasBearerToken || hasLegacySession || hasDevelopmentSession;
}

const PUBLIC_HOSTS = new Set(['statly.com.au']);
const FANTASY_HOSTS = new Set(['fantasy.statly.com.au', 'statly-fantasy.web.app']);
const TIPPING_HOSTS = new Set(['tipping.statly.com.au']);

const PUBLIC_TRADES_PREFIXES = ['/afl', '/fixture'] as const;
/** Served on statly.com.au from the fantasy database, so not in trades-only mode, which has none. */
const PUBLIC_FIXTURE_PREFIXES = ['/fixture', '/api/afl-scores'] as const;
const FANTASY_ONLY_PREFIXES = [
  '/fantasy',
  '/dashboard',
  '/app',
  '/league',
  '/leagues',
  '/players',
  '/player-analysis',
  '/player-rankings',
  '/drafts',
  '/waivers',
  '/live-scoring',
  '/matches',
  '/rankings',
  '/rosters',
  '/stats',
  '/team-analytics',
  '/commissioner',
  '/companion',
  '/leaderboard',
  '/basketball',
  '/move-your-league',
] as const;

/** Everything under the signed-in app's layout, which decides who may enter. */
const SIGNED_IN_APP_PREFIXES = [
  ...FANTASY_ONLY_PREFIXES.filter((prefix) => prefix !== '/fantasy'),
  '/account',
];

const PUBLIC_HOST_FANTASY_REDIRECT_PREFIXES = [
  ...FANTASY_ONLY_PREFIXES,
  '/account',
  '/help',
  '/login',
  '/register',
  '/forgot-password',
] as const;

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/**
 * Perform optimistic routing checks only. Protected server loaders and API handlers remain
 * responsible for verifying the credential before reading or mutating data.
 */
export function routeRequest(request: NextRequest): NextResponse {
  const url = request.nextUrl.clone();
  const pathname = url.pathname;

  if (
    isTradesOnlyMode({ STATLY_TRADES_ONLY: process.env.STATLY_TRADES_ONLY }) &&
    !isServedInTradesOnlyMode(pathname)
  ) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }
    // No such route, so the app's own not-found page answers with a 404.
    url.pathname = '/_trades-only-not-found';
    url.search = '';
    return NextResponse.rewrite(url);
  }

  const rawHost =
    request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.hostname;
  const host = rawHost.split(',')[0].trim().split(':')[0].toLowerCase();

  // Canonicalize www.statly.com.au to the apex public origin before product boundary routing.
  if (host === 'www.statly.com.au') {
    return NextResponse.redirect(new URL(`${pathname}${url.search}`, STATLY_PUBLIC_ORIGIN), 308);
  }

  // Enforce strict hostname boundaries across Statly products so Fantasy routes never render under
  // tipping.statly.com.au or statly.com.au, Tipping routes never render under fantasy.statly.com.au
  // or statly.com.au, and public AFL Trades routes stay on statly.com.au.
  if (PUBLIC_HOSTS.has(host)) {
    // The old Trade Centre address: straight to the trades, not by way of the fantasy site.
    if (pathname === '/tradecentre') {
      return NextResponse.redirect(new URL('/afl/trades', STATLY_PUBLIC_ORIGIN));
    }
    if (pathname === '/tipping' || pathname.startsWith('/tipping/')) {
      return NextResponse.redirect(new URL(`${pathname}${url.search}`, STATLY_TIPPING_ORIGIN));
    }
    if (matchesPrefix(pathname, PUBLIC_HOST_FANTASY_REDIRECT_PREFIXES)) {
      return NextResponse.redirect(new URL(`${pathname}${url.search}`, STATLY_FANTASY_ORIGIN));
    }
    if (
      pathname !== '/api/ping' &&
      !matchesPrefix(pathname, PUBLIC_FIXTURE_PREFIXES) &&
      !isServedInTradesOnlyMode(pathname)
    ) {
      if (pathname.startsWith('/api/')) {
        return NextResponse.json({ error: 'Not found' }, { status: 404 });
      }
      url.pathname = '/_trades-only-not-found';
      url.search = '';
      return NextResponse.rewrite(url);
    }
  }

  if (FANTASY_HOSTS.has(host)) {
    if (pathname === '/tipping' || pathname.startsWith('/tipping/')) {
      return NextResponse.redirect(new URL(`${pathname}${url.search}`, STATLY_TIPPING_ORIGIN));
    }
    if (matchesPrefix(pathname, PUBLIC_TRADES_PREFIXES)) {
      return NextResponse.redirect(new URL(`${pathname}${url.search}`, STATLY_PUBLIC_ORIGIN));
    }
  }

  if (TIPPING_HOSTS.has(host)) {
    if (matchesPrefix(pathname, FANTASY_ONLY_PREFIXES)) {
      return NextResponse.redirect(new URL(`${pathname}${url.search}`, STATLY_FANTASY_ORIGIN));
    }
    if (matchesPrefix(pathname, PUBLIC_TRADES_PREFIXES)) {
      return NextResponse.redirect(new URL(`${pathname}${url.search}`, STATLY_PUBLIC_ORIGIN));
    }
  }

  // Dedicated Fantasy and Tipping hostnames land on their own home pages instead of the public
  // Statly home page, while keeping localhost / statly.com.au / staging unchanged.
  if (pathname === '/') {
    if (FANTASY_HOSTS.has(host)) {
      if (hasOptimisticSession(request)) {
        return NextResponse.redirect(new URL('/dashboard', `https://${host}`));
      }
      url.pathname = '/fantasy';
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set('x-statly-request-path', `${pathname}${request.nextUrl.search}`);
      return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    }
    if (TIPPING_HOSTS.has(host)) {
      if (hasOptimisticSession(request)) {
        return NextResponse.redirect(new URL('/tipping/hub', `https://${host}`));
      }
      url.pathname = '/tipping';
      const requestHeaders = new Headers(request.headers);
      requestHeaders.set('x-statly-request-path', `${pathname}${request.nextUrl.search}`);
      return NextResponse.rewrite(url, { request: { headers: requestHeaders } });
    }
  }

  if (pathname.startsWith('/api/')) {
    if (request.method === 'OPTIONS') {
      const origin = request.headers.get('origin');
      if (!origin || !isSameOriginRequest(request)) {
        return NextResponse.json({ error: 'Invalid request origin' }, { status: 403 });
      }

      const headers = new Headers({
        'Access-Control-Allow-Origin': new URL(origin).origin,
        Vary: 'Origin',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization,Content-Type',
        'Access-Control-Max-Age': '86400',
      });
      return new NextResponse(null, { status: 204, headers });
    }

    const token = getBearerToken(request);
    if (isServerDevelopmentAuthEnabled() && token?.startsWith('dev:')) {
      const userId = token.slice('dev:'.length);
      if (userId === DEVELOPMENT_AUTH_USER_ID) {
        const requestHeaders = new Headers(request.headers);
        requestHeaders.set('x-auth-user', userId);
        return NextResponse.next({ request: { headers: requestHeaders } });
      }
    }

    return NextResponse.next();
  }

  const protectedPrefixes = [
    '/dashboard',
    '/app',
    '/league',
    '/leagues',
    '/basketball',
    // `/tipping` itself is the public tipping home page; the space behind it needs a session.
    '/tipping/hub',
    '/tipping/play',
    '/tipping/gauntlet',
    '/tipping/comps',
  ];
  // The app layout sends a visitor without a session to log in, but Next.js renders the page beside
  // the layout, so by then the whole page has been built and sent. Turning the visitor away here saves
  // that. Local development signs in a request with no credential, so there the layout still decides.
  const isProtected =
    !isPublicAppPage(pathname) &&
    (matchesPrefix(pathname, protectedPrefixes) ||
      (!isServerDevelopmentAuthEnabled() && matchesPrefix(pathname, SIGNED_IN_APP_PREFIXES)));

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-statly-request-path', `${pathname}${request.nextUrl.search}`);

  if (!isProtected) return NextResponse.next({ request: { headers: requestHeaders } });

  if (!hasOptimisticSession(request)) {
    url.pathname = '/login';
    url.searchParams.set('next', request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

const CAMERON_STORY = '/afl/stories/jeremy-cameron';

/** Whether the page about to render will be without the approved trade bundle because it did not load. */
async function tradeBundleMissing(pathname: string): Promise<boolean> {
  if (!TRADE_BUNDLE_PAGE_SOURCES.includes(pathname)) return false;
  // Loaded here because every request runs this file and only these pages need the trade reader.
  const failed = import('@/server/aflTradeIntelligence/publication/publicTradeStoryReads')
    .then(({ publicTradeStoryReads }) => publicTradeStoryReads.status())
    .then((status) => status === 'failed');
  if (pathname !== CAMERON_STORY) return failed;
  // The story itself waits up to 3 seconds for the trades, then goes out without their link. A second
  // wait here would add to that, so unless the bundle is already loaded its answer is not cached.
  const notLoadedYet = new Promise<boolean>((resolve) => setTimeout(() => resolve(true), 0));
  return Promise.race([failed, notLoadedYet]);
}

/**
 * Routes the request, then keeps an answer built without the trade bundle out of every cache. A page
 * cannot set its own headers, and the caching rule in `next.config.mjs` is on its errors too, but a
 * header set here replaces that rule. The bundle this loads is the one the page then reads.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const response = routeRequest(request);
  const rendersHere = response.headers.get('x-middleware-next') === '1';
  if (rendersHere && (await tradeBundleMissing(request.nextUrl.pathname))) {
    response.headers.set('Cache-Control', UNCACHED_CONTROL);
  }
  return response;
}

export const config = {
  matcher: ['/api/:path*', '/((?!api|_next/|favicon.ico).*)'],
};
