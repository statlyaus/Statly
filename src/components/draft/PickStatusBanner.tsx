'use client';

import { buttonStyles } from '@/components/ui/controlStyles';
import type { DraftPickFeedback } from '@/contexts/DraftContext';

export function PickStatusBanner({
  feedback,
  canRetry,
  onRetry,
  onRefresh,
  onDismiss,
}: {
  feedback: DraftPickFeedback;
  canRetry: boolean;
  onRetry: (playerId: string) => void;
  onRefresh: () => void;
  onDismiss: () => void;
}): React.JSX.Element {
  const playerLabel = feedback.playerName ?? 'selected player';
  const buttonClass = buttonStyles({ className: 'shrink-0' });

  if (feedback.status === 'submitting') {
    return (
      <div
        role="status"
        aria-label="Pick status"
        aria-live="polite"
        aria-atomic="true"
        className="mt-4 max-md:mt-0 border border-warning bg-warning/20 px-4 py-3 text-sm font-medium text-foreground"
      >
        Submitting your pick: {playerLabel}. Waiting for the server to confirm.
      </div>
    );
  }

  return (
    <div
      role="alert"
      aria-label="Pick status"
      className="mt-4 max-md:mt-0 flex flex-col gap-3 border border-destructive-text bg-destructive-soft px-4 py-3 text-sm text-foreground sm:flex-row sm:items-center sm:justify-between"
    >
      <p>
        <span className="font-semibold">Pick not made: {playerLabel}.</span> {feedback.message}
      </p>
      <div className="flex gap-2">
        {feedback.recovery === 'retry' && canRetry ? (
          <button type="button" onClick={() => onRetry(feedback.playerId)} className={buttonClass}>
            Retry pick
          </button>
        ) : null}
        {feedback.recovery === 'refresh' ? (
          <button type="button" onClick={onRefresh} className={buttonClass}>
            Refresh room
          </button>
        ) : null}
        <button type="button" onClick={onDismiss} className={buttonClass}>
          Dismiss
        </button>
      </div>
    </div>
  );
}
