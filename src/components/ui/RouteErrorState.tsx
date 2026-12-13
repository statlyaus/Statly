'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { RefreshCw, AlertTriangle } from 'lucide-react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { captureError } from '@/lib/sentry-utils';

export interface RouteErrorStateProps {
  error: Error & { digest?: string };
  /** Next's `retry`: fetches the page again. `reset` only re-renders the failed result, so a server
   * error came straight back and Try again looked dead. */
  retry: () => void;
  /** Reported with the error so the failing route group is identifiable. */
  boundary: string;
  homeHref: string;
  homeLabel: string;
  hint: string;
}

/**
 * Why the page failed, as far as the error can tell: a digest means the server failed, so the fault is
 * ours; without one it may be the visitor's connection (a chunk that did not download) or our code.
 */
export function failureReason(error: { digest?: string }): string {
  return error.digest
    ? 'The problem is on our side.'
    : 'It may be your connection, or a fault on our side.';
}

/**
 * The body of a route group's error.tsx. It renders inside the group's layout, so the header and
 * footer stay usable when one page fails. Raw error text can expose internals; it is reported, not
 * shown. The heading and its reason are an alert, so a page that fails after an in-page navigation
 * (title unchanged, focus where it was) is still announced; the buttons follow it.
 */
export function RouteErrorState({
  error,
  retry,
  boundary,
  homeHref,
  homeLabel,
  hint,
}: RouteErrorStateProps) {
  useEffect(() => {
    captureError(error, { boundary, digest: error.digest });
  }, [boundary, error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-4">
      <div className="max-w-md text-center">
        <div className="mx-auto mb-4 h-12 w-12 text-destructive-text">
          <AlertTriangle aria-hidden="true" />
        </div>
        <div role="alert">
          <h1 className="mb-2 text-2xl font-semibold text-foreground">This page could not load</h1>
          <p className="mb-4 text-muted-foreground">
            {failureReason(error)} {hint}
          </p>
        </div>
        {error.digest && (
          <p className="mb-4 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
        )}
        {/* Stacked on a phone, both actions are one width (Apple, Lockups: same size in a group). */}
        <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:justify-center">
          <button type="button" onClick={retry} className={buttonStyles({ variant: 'primary' })}>
            <RefreshCw aria-hidden="true" className="size-5" />
            Try again
          </button>
          <Link href={homeHref} className={buttonStyles()}>
            {homeLabel}
          </Link>
        </div>
      </div>
    </div>
  );
}
