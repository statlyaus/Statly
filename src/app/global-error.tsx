'use client';

import { useEffect } from 'react';
import { RefreshCw, AlertTriangle } from 'lucide-react';

import { StatlyWordmark } from '@/components/brand/StatlyWordmark';
import { failureReason } from '@/components/ui/RouteErrorState';
import { buttonStyles } from '@/components/ui/controlStyles';
// global-error replaces the root layout, so it must load the global styles and tokens itself.
import '@/index.css';
import { captureException } from '@/lib/sentry-utils';

export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    captureException(error);
  }, [error]);

  return (
    <html lang="en-AU" data-theme="light">
      <body className="font-sans">
        <main className="flex min-h-screen items-center justify-center bg-background p-4 text-foreground">
          <div className="max-w-md text-center">
            <p className="mb-6">
              <StatlyWordmark className="text-foreground" />
            </p>
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center text-destructive-text">
              <AlertTriangle aria-hidden="true" className="size-12" />
            </div>
            {/* Reports go out only where a Sentry DSN is set, so the page promises none. */}
            <div role="alert">
              <h1 className="mb-2 text-2xl font-semibold">Something went wrong</h1>
              <p className="mb-4 text-muted-foreground">
                {failureReason(error)} Try again, or head back to the home page.
              </p>
            </div>
            {error.digest && (
              <p className="mb-4 font-mono text-xs text-muted-foreground">
                Reference: {error.digest}
              </p>
            )}
            <div className="flex flex-col items-center gap-2 sm:flex-row sm:justify-center">
              <button
                type="button"
                onClick={retry}
                className={buttonStyles({ variant: 'primary' })}
              >
                <RefreshCw aria-hidden="true" className="size-5" />
                Try again
              </button>
              {/* A full page load, because the root layout itself failed. */}
              <a href="/" className={buttonStyles()}>
                Go home
              </a>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
