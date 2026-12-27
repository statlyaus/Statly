import { getSentryClient, type SentryClient } from '@/lib/sentry/clientInstrumentation';

function withSentryClient(operation: (sentry: SentryClient) => void): void {
  const sentryClient = getSentryClient();
  if (!sentryClient) return;
  operation(sentryClient);
}

/**
 * Capture an error manually
 */
export const captureError = (error: unknown, context?: Record<string, unknown>): void => {
  withSentryClient((sentry) => {
    sentry.captureException(error, {
      contexts: context ? { custom: context } : undefined,
    });
  });
};

export const captureException = captureError;
