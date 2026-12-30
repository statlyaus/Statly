import { buildContentSecurityPolicyReportOnlyHeaders } from './config/contentSecurityPolicy.mjs';
import { buildPublicPageCachingHeaders } from './config/publicPageCaching.mjs';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,

  turbopack: {
    root: process.cwd(),
  },

  images: {
    localPatterns: [
      {
        pathname: '/brand/**',
      },
      {
        pathname: '/Assets/**',
      },
    ],
  },

  async headers() {
    return [
      {
        source: '/(.*)',
        headers: [
          // Existing header
          {
            key: 'Cross-Origin-Opener-Policy',
            value: 'same-origin-allow-popups',
          },
          // Production security headers
          {
            key: 'X-Frame-Options',
            value: 'DENY',
          },
          {
            key: 'X-Content-Type-Options',
            value: 'nosniff',
          },
          {
            key: 'Referrer-Policy',
            value: 'origin-when-cross-origin',
          },
          // Report-Only until the Sentry CSP reports are clean, then switch to enforce.
          ...buildContentSecurityPolicyReportOnlyHeaders(process.env),
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=(), payment=()',
          },
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=31536000; includeSubDomains; preload',
          },
        ],
      },
      ...buildPublicPageCachingHeaders(),
    ];
  },

  async redirects() {
    return [
      {
        source: '/leagues',
        destination: '/dashboard',
        permanent: false,
      },
      // Drafts are created from a league's Draft tab; the standalone create and settings pages are gone.
      { source: '/drafts/create', destination: '/drafts', permanent: true },
      { source: '/drafts/settings', destination: '/drafts', permanent: true },
      // This page explained A+ to D trade grades, which Statly no longer plans to publish.
      {
        source: '/draft/trades/methodology',
        destination: '/afl/trades/method',
        permanent: true,
      },
      // The old draft and trade record. Only its own sections: `/draft/<id>` is a draft room address in
      // the phone app's notifications.
      { source: '/draft', destination: '/afl/trades', permanent: true },
      {
        source: '/draft/(trades|drafts|clubs|outcomes)/:path*',
        destination: '/afl/trades',
        permanent: true,
      },
    ];
  },

  // Production optimizations
  output: 'standalone',
  serverExternalPackages: ['bullmq'],
  // The trade share card reads its fonts from disk (src/app/(public)/afl/trades/[tradeId]/share-card).
  outputFileTracingIncludes: { '/afl/trades/*/share-card': ['./src/assets/fonts/*.ttf'] },
  poweredByHeader: false,
  generateEtags: false,

  // Experimental features
  experimental: {
    optimizePackageImports: ['lucide-react', 'date-fns'],
    // Cloud Run starts from zero, so load each route when it is asked for, not all of them at boot.
    preloadEntriesOnStart: false,
  },
};

const sentryWebpackPluginOptions = {
  silent: true, // Suppresses source map upload logs during build
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
};

// Source-map generation and upload are production build concerns. Keeping both
// the package and wrapper out of `next dev` avoids loading its build tooling for
// every local compilation while preserving the existing production behavior.
let exportedConfig = nextConfig;

if (process.env.NODE_ENV === 'production') {
  const { withSentryConfig } = await import('@sentry/nextjs/config');
  exportedConfig = withSentryConfig(nextConfig, sentryWebpackPluginOptions);
}

export default exportedConfig;
