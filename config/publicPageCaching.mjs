// Firebase Hosting (Fastly CDN) + browser caching for the public pages. They show the same thing to
// every visitor and change only when a deploy changes the code or the approved trade bundle, and
// every deploy purges Firebase Hosting's CDN cache.

// The public pages and dynamic metadata routes rendered per request (`export const dynamic =
// 'force-dynamic'`). Next.js sends dynamic pages with `Cache-Control: private, no-cache, no-store`
// (which blocks both CDN caching and browser back/forward restoration) and dynamic route handlers
// like `/sitemap.xml` with `max-age=0, must-revalidate` (no `s-maxage`, so Firebase Hosting's CDN
// misses on every request).
//
// Prerendered pages (`/afl/trades/method`, `/privacy`, `/terms`, `/data-deletion`, methodology
// pages) and ISR pages built on first visit and kept until the next deploy (each trade and club
// page) stay off this list so they keep Next.js's own `s-maxage=31536000` CDN rule; trade share
// cards keep `ImageResponse`'s immutable cache header on 200 and `no-store` on 503.
// `tests/unit/public-page-caching.test.ts` checks this list against `src/app/(public)/**/page.tsx`.
const DYNAMIC_PUBLIC_PAGE_SOURCES = [
  '/',
  '/afl',
  '/afl/trades',
  '/afl/trades/general-managers',
  '/afl/stories/jeremy-cameron',
  '/draft/trades',
  '/draft/trades/:tradeId((?!methodology$)[^/]+)',
  '/draft/drafts',
  '/draft/drafts/:year',
  '/draft/clubs',
  '/draft/clubs/:clubSlug',
  '/draft/outcomes',
  '/sitemap.xml',
];

/**
 * Dynamic public pages left on Next.js's own `no-store`, with every page under them: the fixture's times
 * and scores change without a deploy, and a failed read must not be kept for an hour.
 */
export const UNCACHED_PUBLIC_PAGE_SOURCES = ['/fixture'];

/**
 * The pages above that read the approved trade bundle. The rule cannot see whether a page failed: it
 * is added to every answer from the address, an error or a page without its trades included, and Next.js
 * keeps it. So `src/proxy.ts` replaces it with `UNCACHED_CONTROL` on these addresses while the bundle
 * cannot be loaded.
 */
export const TRADE_BUNDLE_PAGE_SOURCES = [
  '/',
  '/afl',
  '/afl/trades',
  '/afl/trades/general-managers',
  '/afl/stories/jeremy-cameron',
  '/sitemap.xml',
];

export const UNCACHED_CONTROL = 'private, no-cache, no-store, max-age=0, must-revalidate';

// Browsers see `max-age=0` (without `no-store`, so back/forward cache still restores instantly,
// while new visits revalidate with the edge). Shared CDN caches (Firebase Hosting / Fastly) see
// `s-maxage=3600, stale-while-revalidate=86400`: one hour fresh at the edge, then served stale up
// to a day while one background request refreshes it, and purged immediately on every deploy.
export const PUBLIC_PAGE_CACHE_CONTROL =
  'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400';

// Unhashed static media under public/ (masthead SVGs, story illustrations).
const STATIC_ASSET_SOURCES = ['/Assets/:path*', '/brand/:path*'];

export const STATIC_ASSET_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';

/** Header rules for `next.config.mjs`. */
export function buildPublicPageCachingHeaders() {
  return [
    ...DYNAMIC_PUBLIC_PAGE_SOURCES.map((source) => ({
      source,
      headers: [{ key: 'Cache-Control', value: PUBLIC_PAGE_CACHE_CONTROL }],
    })),
    ...STATIC_ASSET_SOURCES.map((source) => ({
      source,
      headers: [{ key: 'Cache-Control', value: STATIC_ASSET_CACHE_CONTROL }],
    })),
  ];
}
