import * as Sentry from '@sentry/react-native';
import type { ComponentType } from 'react';

import { sentryDsn } from '~/config';

/** Crash reports carry no name, email, address or typed words, as the privacy policy says. */
export function startCrashReports(): void {
  if (!sentryDsn || __DEV__) return;
  Sentry.init({
    dsn: sentryDsn,
    sendDefaultPii: false,
    tracesSampleRate: 0,
    beforeBreadcrumb: (breadcrumb) => (breadcrumb.category === 'console' ? null : breadcrumb),
  });
}

export function withCrashReports<P extends Record<string, unknown>>(
  component: ComponentType<P>
): ComponentType<P> {
  return sentryDsn && !__DEV__ ? Sentry.wrap(component) : component;
}

export function reportError(error: unknown): void {
  if (sentryDsn && !__DEV__) Sentry.captureException(error);
}
