// The values the browser's `web-vitals` library reports, shared by the ingestion route, the
// web-vitals worker and the persistence record so the three cannot drift apart again.
export const WEB_VITAL_NAMES = ['CLS', 'FID', 'FCP', 'INP', 'LCP', 'TTFB'] as const;
export type WebVitalName = (typeof WEB_VITAL_NAMES)[number];

export const WEB_VITAL_NAVIGATION_TYPES = [
  'navigate',
  'reload',
  'back-forward',
  'back-forward-cache',
  'prerender',
  'restore',
] as const;
export type WebVitalNavigationType = (typeof WEB_VITAL_NAVIGATION_TYPES)[number];
