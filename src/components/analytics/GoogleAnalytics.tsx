'use client';

import type { ReactElement } from 'react';
import { useEffect } from 'react';
import Script from 'next/script';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

interface GoogleAnalyticsProps {
  readonly measurementId: string;
}

export function GoogleAnalytics({ measurementId }: GoogleAnalyticsProps): ReactElement {
  useEffect(() => {
    window.dataLayer = window.dataLayer ?? [];
    if (!window.gtag) {
      window.gtag = function gtag(): void {
        // GA4 gtag.js expects an Arguments object pushed onto dataLayer, not a plain Array.
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer?.push(arguments);
      };
    }
    window.gtag('js', new Date());
    window.gtag('config', measurementId);
  }, [measurementId]);

  return (
    <Script
      src={`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(measurementId)}`}
      strategy="afterInteractive"
    />
  );
}
