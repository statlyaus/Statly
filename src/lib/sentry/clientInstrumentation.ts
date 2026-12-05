// The browser Sentry SDK is about 500 KB of JavaScript. It loads in its own chunk, and only when a
// DSN is set, so a visitor to a build without one downloads none of it. Development builds also
// need NEXT_PUBLIC_ENABLE_DEVELOPMENT_SENTRY=true.
export type SentryClient = typeof import('@sentry/nextjs');
export type SentryClientOptions = Parameters<SentryClient['init']>[0];
export type RouterTransitionArguments = Parameters<
  SentryClient['captureRouterTransitionStart']
>;

let sentryClient: SentryClient | null = null;
let sentryClientPromise: Promise<SentryClient | null> | null = null;

function sentryIsEnabled(options: SentryClientOptions): boolean {
  if (!options.dsn) return false;
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.NEXT_PUBLIC_ENABLE_DEVELOPMENT_SENTRY === 'true'
  );
}

export function initializeSentryClient(options: SentryClientOptions): void {
  if (!sentryIsEnabled(options) || sentryClient || sentryClientPromise) return;

  sentryClientPromise = import('@sentry/nextjs')
    .then((client) => {
      client.init(options);
      sentryClient = client;
      return client;
    })
    .catch((error: unknown) => {
      sentryClientPromise = null;
      console.warn('Sentry initialization failed:', error);
      return null;
    });
}

export function captureRouterTransitionStart(...args: RouterTransitionArguments): void {
  sentryClient?.captureRouterTransitionStart(...args);
}

export function getSentryClient(): SentryClient | null {
  return sentryClient;
}
