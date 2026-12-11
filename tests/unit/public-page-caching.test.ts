import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';

import { getPathMatch } from 'next/dist/shared/lib/router/utils/path-match';
import { describe, expect, it } from 'vitest';

import {
  buildPublicPageCachingHeaders,
  PUBLIC_PAGE_BROWSER_CACHE_CONTROL,
  PUBLIC_PAGE_CDN_CACHE_CONTROL,
  STATIC_ASSET_CACHE_CONTROL,
} from '../../config/publicPageCaching.mjs';

/**
 * The public pages are cached at Netlify's CDN so visits, crawlers and link prefetches stop
 * rendering in a function each time. Only anonymous public pages may be cached.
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

const cdnHeadersFor = (pathname: string) =>
  headersFor(pathname).filter(({ key }) => key.startsWith('Netlify-'));

const browserCacheControlFor = (pathname: string) =>
  headersFor(pathname)
    .filter(({ key }) => key.toLowerCase() === 'cache-control')
    .map(({ value }) => value);

/** Every page under src/app/(public), with a sample address and whether it renders per request. */
function publicPages() {
  const root = join(process.cwd(), 'src', 'app', '(public)');
  return readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.split(sep).at(-1) === 'page.tsx')
    .map((file) => {
      const segments = file
        .split(sep)
        .slice(0, -1)
        .map((segment) => (segment.startsWith('[') ? '2019' : segment));
      return {
        pathname: `/${segments.join('/')}`,
        dynamic: /export const dynamic = 'force-dynamic'/.test(
          readFileSync(join(root, file), 'utf8')
        ),
      };
    });
}

describe('public page CDN caching', () => {
  it.each(['/afl/trades', '/draft/trades'])(
    'caches %s at the CDN, keyed on its query string',
    (pathname) => {
      expect(cdnHeadersFor(pathname)).toEqual([
        { key: 'Netlify-CDN-Cache-Control', value: PUBLIC_PAGE_CDN_CACHE_CONTROL },
        { key: 'Netlify-Vary', value: 'query' },
      ]);
    }
  );

  it.each([
    '/',
    '/afl',
    '/afl/trades/method',
    '/afl/trades/general-managers',
    '/afl/trades/external-transaction:40cb6950',
    '/afl/trades/clubs/fremantle',
    '/afl/trades/external-transaction:40cb6950/share-card',
    '/afl/stories/jeremy-cameron',
    '/draft',
    '/draft/drafts/2019',
    '/draft/clubs/geelong',
    '/draft/outcomes/methodology',
    '/privacy',
    '/terms',
    '/data-deletion',
    '/sitemap.xml',
  ])('caches %s at the CDN without varying on query strings', (pathname) => {
    expect(cdnHeadersFor(pathname)).toEqual([
      { key: 'Netlify-CDN-Cache-Control', value: PUBLIC_PAGE_CDN_CACHE_CONTROL },
    ]);
  });

  it.each([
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

  it('lets the shared cache store the page, but only for a bounded time', () => {
    expect(PUBLIC_PAGE_CDN_CACHE_CONTROL).toMatch(/^public, durable, /);
    expect(PUBLIC_PAGE_CDN_CACHE_CONTROL).toContain('s-maxage=3600');
    expect(PUBLIC_PAGE_CDN_CACHE_CONTROL).toContain('stale-while-revalidate=31536000');
    expect(PUBLIC_PAGE_CDN_CACHE_CONTROL).not.toMatch(/private|no-store|no-cache/);
  });

  it.each(['/Assets/stories/market/stadium.webp', '/brand/masthead-mcg.svg'])(
    'caches static public media %s in the browser and CDN',
    (pathname) => {
      expect(browserCacheControlFor(pathname)).toEqual([STATIC_ASSET_CACHE_CONTROL]);
    }
  );
});

describe('public page browser caching', () => {
  it('lets the browser keep the page for back and forward, but revalidate it for a new visit', () => {
    expect(PUBLIC_PAGE_BROWSER_CACHE_CONTROL).toBe('public, max-age=0, must-revalidate');
  });

  // Next.js sends no-store for per-request pages, which rules out the back/forward cache. A
  // prerendered page must keep the Cache-Control Next.js gives it, because Netlify's runtime turns
  // that header into the page's CDN rule.
  it.each(publicPages())('$pathname: browser rule matches how the page renders', (page) => {
    expect(cdnHeadersFor(page.pathname)).toContainEqual({
      key: 'Netlify-CDN-Cache-Control',
      value: PUBLIC_PAGE_CDN_CACHE_CONTROL,
    });
    expect(browserCacheControlFor(page.pathname)).toEqual(
      page.dynamic ? [PUBLIC_PAGE_BROWSER_CACHE_CONTROL] : []
    );
  });

  it.each([
    '/afl/trades/method',
    '/draft/trades/methodology',
    '/draft/outcomes/methodology',
    '/afl/trades/external-transaction:40cb6950/share-card',
    // Built on first visit and kept until the next deploy: Next.js sends no no-store for those.
    '/afl/trades/external-transaction:40cb6950',
    '/afl/trades/clubs/gold-coast',
    '/sitemap.xml',
    '/privacy',
  ])('leaves the Cache-Control of %s to Next.js', (pathname) => {
    expect(browserCacheControlFor(pathname)).toEqual([]);
  });

  it.each(['/', '/afl/trades', '/afl/trades/general-managers', '/draft/trades/4512'])(
    'sends %s without no-store',
    (pathname) => {
      expect(browserCacheControlFor(pathname)).toEqual([PUBLIC_PAGE_BROWSER_CACHE_CONTROL]);
    }
  );
});
