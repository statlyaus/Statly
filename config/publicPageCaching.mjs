// Netlify CDN caching for the public pages (owner, 2026-11-18). They show the same thing to every
// visitor and change only when a deploy changes the code or the approved trade bundle, and every
// deploy purges Netlify's cache. Uncached, every visit, crawler hit and link prefetch rendered in a
// function, which spent the free plan's monthly credits in two days.

const PUBLIC_PAGE_SOURCES = [
  '/',
  '/afl/:path*',
  '/draft/:path*',
  '/privacy',
  '/terms',
  '/data-deletion',
  '/sitemap.xml',
];

// The public pages rendered on every request (`export const dynamic = 'force-dynamic'`). Next.js
// sends those with `Cache-Control: private, no-cache, no-store`, and `no-store` keeps the browser
// from restoring the page from its back/forward cache. Prerendered pages (/afl/trades/method, the
// methodology and legal pages) and the pages built on first visit and kept until the next deploy
// (each trade and each club, 2026-12-07) stay off this list: Netlify's runtime builds their CDN rule from the
// Cache-Control Next.js gives them, so replacing it would stop the CDN caching them.
// tests/unit/public-page-caching.test.ts checks this list against the page files.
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
];

// Public pages whose output changes with query parameters (?club=, ?year=, ?sort=, ?q=).
// Keeping Netlify-Vary: query on these routes only prevents UTM/referrer parameters (?utm_*,
// ?fbclid=, ?gclid=) from busting the CDN cache on query-independent trade, club, and story pages.
const QUERY_VARIED_PUBLIC_PAGE_SOURCES = ['/afl/trades', '/draft/trades'];

// One hour fresh at the CDN, then served stale until the next deploy while one background request
// refreshes it. Keeping s-maxage at an hour bounds how long a transient "trades unavailable" page
// stays fresh, while a long stale-while-revalidate window stops idle pages from blocking visitors on
// a cold serverless render. Every deploy purges Netlify's cache.
export const PUBLIC_PAGE_CDN_CACHE_CONTROL =
  'public, durable, s-maxage=3600, stale-while-revalidate=31536000';

// The browser may keep the page, so back and forward can restore it, but asks the server again
// before reusing it for a new visit. Netlify's CDN follows Netlify-CDN-Cache-Control, not this.
export const PUBLIC_PAGE_BROWSER_CACHE_CONTROL = 'public, max-age=0, must-revalidate';

// Unhashed static media under public/ (masthead SVGs, story illustrations). Without an explicit
// header, Netlify serves them with max-age=0, must-revalidate, forcing a round-trip on every visit.
const STATIC_ASSET_SOURCES = ['/Assets/:path*', '/brand/:path*'];

export const STATIC_ASSET_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';

/** Header rules for `next.config.mjs`. */
export function buildPublicPageCachingHeaders() {
  return [
    ...PUBLIC_PAGE_SOURCES.map((source) => ({
      source,
      headers: [{ key: 'Netlify-CDN-Cache-Control', value: PUBLIC_PAGE_CDN_CACHE_CONTROL }],
    })),
    ...QUERY_VARIED_PUBLIC_PAGE_SOURCES.map((source) => ({
      source,
      headers: [{ key: 'Netlify-Vary', value: 'query' }],
    })),
    ...DYNAMIC_PUBLIC_PAGE_SOURCES.map((source) => ({
      source,
      headers: [{ key: 'Cache-Control', value: PUBLIC_PAGE_BROWSER_CACHE_CONTROL }],
    })),
    ...STATIC_ASSET_SOURCES.map((source) => ({
      source,
      headers: [{ key: 'Cache-Control', value: STATIC_ASSET_CACHE_CONTROL }],
    })),
  ];
}
