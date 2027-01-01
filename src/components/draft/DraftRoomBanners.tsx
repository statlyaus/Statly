'use client';

import { buttonStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';

export function DraftRoomLoadingScreen() {
  return (
    <div className="flex min-h-[calc(100vh-var(--draft-room-bar))] items-center justify-center bg-background">
      <div className="text-center">
        <Spinner size="lg" label="Loading the draft room" hideLabel className="mb-6" />
        <h2 className="heading-section mb-2 text-foreground">Loading Draft Room</h2>
        <p className="text-muted-foreground">Preparing your draft experience...</p>
      </div>
    </div>
  );
}

export function DraftRoomErrorScreen({
  error,
  onRetry,
  onReload,
}: {
  error: string;
  onRetry: () => void;
  onReload: () => void;
}) {
  return (
    <div className="flex min-h-[calc(100vh-var(--draft-room-bar))] items-center justify-center bg-background p-4">
      <div className="w-full max-w-md text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center bg-destructive/10">
          <svg
            className="h-8 w-8 text-destructive-text"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.732-.833-2.5 0L4.268 19c-.77.833.192 2.5 1.732 2.5z"
            />
          </svg>
        </div>
        <h2 className="heading-section mb-4 text-foreground">Draft Error</h2>
        <p className="mb-6 text-muted-foreground">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className={buttonStyles({ variant: 'primary', className: 'mr-2' })}
        >
          Reload draft
        </button>
        <button type="button" onClick={onReload} className={buttonStyles()}>
          Reload page
        </button>
      </div>
    </div>
  );
}

export function DraftRoomNotFoundScreen() {
  return (
    <div className="flex min-h-[calc(100vh-var(--draft-room-bar))] items-center justify-center bg-background">
      <div className="text-center">
        <h2 className="heading-section mb-4 text-foreground">Draft Not Found</h2>
        <p className="text-muted-foreground">
          The draft you&apos;re looking for doesn&apos;t exist.
        </p>
      </div>
    </div>
  );
}

export function DraftStartFeedbackBanner({
  message,
  isSaving,
  onRetry,
  onDismiss,
}: {
  message: string;
  isSaving: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      aria-label="Draft start status"
      className="flex flex-col gap-3 border border-destructive-text bg-destructive-soft px-4 py-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <p>
        <span className="font-semibold">The draft did not start.</span> {message}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onRetry}
          disabled={isSaving}
          className={buttonStyles({ className: 'shrink-0' })}
        >
          Start draft again
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss draft start message"
          className={buttonStyles({ className: 'shrink-0' })}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

export function WatchlistFeedbackBanner({
  onRetry,
  onDismiss,
}: {
  onRetry: () => void;
  onDismiss: () => void;
}) {
  return (
    <div
      role="alert"
      aria-label="Watchlist status"
      className="mt-4 max-md:mt-0 flex flex-col gap-3 border border-destructive-text bg-destructive-soft px-4 py-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <p>Watchlist not updated. Check your connection and try again.</p>
      <div className="flex gap-2">
        <button type="button" onClick={onRetry} className={buttonStyles({ className: 'shrink-0' })}>
          Try again
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss watchlist message"
          className={buttonStyles({ className: 'shrink-0' })}
        >
          Dismiss
        </button>
      </div>
    </div>
  );
}

export function DraftQueueFeedbackBanner({
  feedback,
  isPending,
  announcement,
  onRetry,
  onDismiss,
}: {
  feedback: { kind: 'error' | 'success'; message: string } | null;
  isPending: boolean;
  announcement: string | null;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  if (feedback) {
    return (
      <div
        className={`mt-4 max-md:mt-0 flex flex-col gap-3 border px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between ${
          feedback.kind === 'error'
            ? 'border-destructive/40 bg-destructive/10 text-foreground'
            : 'border-border bg-card text-foreground'
        }`}
      >
        <p
          role={feedback.kind === 'error' && !isPending ? 'alert' : 'status'}
          aria-live={feedback.kind === 'success' || isPending ? 'polite' : undefined}
          aria-atomic="true"
        >
          {feedback.kind === 'error' && isPending ? 'Retrying queue update…' : feedback.message}
        </p>
        <button
          type="button"
          onClick={() => {
            if (isPending) return;
            if (feedback.kind === 'error') {
              onRetry();
            } else {
              onDismiss();
            }
          }}
          aria-disabled={isPending}
          className={buttonStyles({ className: 'shrink-0' })}
        >
          {feedback.kind === 'error' ? 'Retry queue update' : 'Dismiss'}
        </button>
      </div>
    );
  }

  if (isPending) {
    return (
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        Saving queue…
      </div>
    );
  }

  if (announcement) {
    return (
      <p role="status" aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </p>
    );
  }

  return null;
}
