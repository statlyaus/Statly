import type { Metadata, Viewport } from 'next';
import type { ReactElement, ReactNode } from 'react';
import { Caveat, Geist, Saira } from 'next/font/google';
import Script from 'next/script';

import webManifest from '../../public/manifest.json';

import '@/index.css';

import { PageTransitionOverlay } from '@/components/navigation/PageTransitionOverlay';
import { PageErrorBoundary } from '@/components/ui/ErrorBoundary';

import { SITE_ORIGIN } from './siteMetadata';

// The three brand typefaces (docs/product/style-guide.md, "Type"): Geist for display and UI, Saira
// for reading and table numbers, Caveat for one hand note per view.
const geist = Geist({
  subsets: ['latin'],
  variable: '--font-geist',
});
const saira = Saira({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-saira',
});
const caveat = Caveat({
  subsets: ['latin'],
  weight: ['700'],
  variable: '--font-caveat',
  // Only a few notes far down the home page use it, so it is not preloaded: a page without a hand
  // note never downloads it.
  preload: false,
});

export const viewport: Viewport = {
  interactiveWidget: 'resizes-content',
  themeColor: webManifest.theme_color,
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  // Page paths in canonical links and share cards resolve against the public site.
  metadataBase: new URL(SITE_ORIGIN),
  title: 'Statly',
  description: 'AFL trades, valued by what the players and picks went on to do.',
  manifest: '/manifest.json',
  // The brand board's Sherrin tile. The PNG and ICO are fallbacks for browsers without SVG favicons.
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/brand/statly-sherrin-icon-180.png', type: 'image/png', sizes: '180x180' },
    ],
    apple: '/brand/statly-sherrin-icon-180.png',
  },
};

const rawMeasurementId = process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID?.trim() ?? '';
const gaMeasurementId =
  process.env.NODE_ENV === 'production' && /^G-[A-Z0-9]+$/i.test(rawMeasurementId)
    ? rawMeasurementId
    : null;

export default function RootLayout({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <html
      lang="en-AU"
      data-theme="light"
      className={`${geist.variable} ${saira.variable} ${caveat.variable}`}
    >
      <body className="font-sans" suppressHydrationWarning>
        {gaMeasurementId ? (
          <>
            <Script
              src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(gaMeasurementId)}`}
              strategy="afterInteractive"
            />
            <Script id="statly-ga4-init" strategy="afterInteractive">
              {`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${JSON.stringify(gaMeasurementId)});`}
            </Script>
          </>
        ) : null}
        <PageTransitionOverlay />
        <PageErrorBoundary name="RootLayout">{children}</PageErrorBoundary>
      </body>
    </html>
  );
}
