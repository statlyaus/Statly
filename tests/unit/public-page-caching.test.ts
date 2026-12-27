import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { describe, expect, it } from 'vitest';

import {
  buildPublicPageCachingHeaders,
  PUBLIC_PAGE_CACHE_CONTROL,
  STATIC_ASSET_CACHE_CONTROL,
  TRADE_BUNDLE_PAGE_SOURCES,
  UNCACHED_PUBLIC_PAGE_SOURCES,
} from '../../config/publicPageCaching.mjs';

/**
 * Dynamic public pages override Next.js's default `no-store` with `max-age=0, s-maxage=3600` so
 * Firebase Hosting's CDN caches them at the edge while browsers keep back/forward cache support
 * and revalidate on fresh visits. Prerendered / ISR public pages keep Next.js's own `s-maxage`.
 * Authenticated and API routes are never matched.
 */

const rules = buildPublicPageCachingHeaders();

// The same matcher options Next.js uses for `headers()` sources.
const headersFor = (pathname: string) =>
  rules
    .filter(
      (rule) =>
        getPathMatch(rule.source, { strict: true, removeUnnamedParams: true })(pathname) !== false
    )
    .flatMap((rule) => rule.headers);

const cacheControlFor = (pathname: string) =>
  headersFor(pathname)
    .filter(({ key }) => key.toLowerCase() === 'cache-control')
    .map(({ value }) => value);

/** Every page under src/app/(public), with a sample address and whether it renders per request. */
function publicPages() {
  const root = join(process.cwd(), 'src', 'app', '(public)');
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => {
      const parts = file.split(sep);
      return parts.at(-1) === 'page.tsx' && !parts.some((segment) => segment.startsWith('@'));
    })
    .map((file) => {
      const segments = file
        .split(sep)
        .slice(0, -1)
        .map((segment) => (segment.startsWith('[') ? '2019' : segment));
      const source = readFileSync(join(root, file), 'utf8');
      return {
        pathname: `/${segments.join('/')}`,
        dynamic: /export const dynamic = 'force-dynamic'/.test(source),
        readsTrades: source.includes('publicTradeStoryReads'),
      };
    });
}

describe('public page CDN and browser caching', () => {
  it('revalidates in browsers while caching for one hour at the shared CDN', () => {
    expect(PUBLIC_PAGE_CACHE_CONTROL).toBe(
      'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400'
    );
    expect(PUBLIC_PAGE_CACHE_CONTROL).not.toMatch(/private|no-store|no-cache|must-revalidate/);
  });

  it.each(publicPages())('$pathname: Cache-Control override matches render mode', (page) => {
    const cached =
      page.dynamic &&
      !UNCACHED_PUBLIC_PAGE_SOURCES.some(
        (source) => page.pathname === source || page.pathname.startsWith(`${source}/`)
      );
    expect(cacheControlFor(page.pathname)).toEqual(cached ? [PUBLIC_PAGE_CACHE_CONTROL] : []);
  });

  it('knows every per-request page that reads the trade bundle, so a failed one is not cached', () => {
    const reading = publicPages()
      .filter(({ dynamic, readsTrades }) => dynamic && readsTrades)
      .map(({ pathname }) => pathname);
    expect([...TRADE_BUNDLE_PAGE_SOURCES].sort()).toEqual([...reading, '/sitemap.xml'].sort());
  });

  it.each([
    '/',
    '/afl',
    '/afl/trades',
    '/afl/trades/general-managers',
    '/afl/stories/jeremy-cameron',
    '/draft/trades',
    '/draft/trades/4512',
    '/draft/drafts/2019',
    '/draft/clubs/geelong',
    '/draft/outcomes',
    '/sitemap.xml',
  ])('sets CDN + browser Cache-Control on dynamic public route %s', (pathname) => {
    expect(cacheControlFor(pathname)).toEqual([PUBLIC_PAGE_CACHE_CONTROL]);
  });

  it.each([
    '/afl/trades/method',
    '/draft/outcomes/methodology',
    '/afl/trades/external-transaction:40cb6950/share-card',
    // Built on first visit and kept until the next deploy: Next.js supplies s-maxage=31536000.
    '/afl/trades/external-transaction:40cb6950',
    '/afl/trades/clubs/gold-coast',
    '/privacy',
    '/terms',
    '/data-deletion',
  ])('leaves prerendered / ISR / route-handler Cache-Control of %s to Next.js', (pathname) => {
    expect(cacheControlFor(pathname)).toEqual([]);
  });

  it.each([
    '/fixture',
    '/fixture/ladder',
    '/fixture/2027-r1-syd-gee',
    '/fixture/clubs/geelong/calendar.ics',
    '/api/afl-scores',
    '/api/draft-trades',
    '/api/admin/afl-trade-story-bundle',
    '/api/cron/trades',
    '/dashboard',
    '/league/abc',
    '/login',
    '/aflx',
    '/drafts/create',
  ])('never caches %s', (pathname) => {
    expect(headersFor(pathname)).toEqual([]);
  });

  it.each(['/Assets/stories/market/stadium.webp', '/brand/masthead-mcg.svg'])(
    'caches static public media %s in the browser and CDN',
    (pathname) => {
      expect(cacheControlFor(pathname)).toEqual([STATIC_ASSET_CACHE_CONTROL]);
    }
  );
});
