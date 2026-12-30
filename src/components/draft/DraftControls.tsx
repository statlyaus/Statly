'use client';

import { useState, useCallback, memo, useRef, useEffect } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { buttonStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import { fetchApi } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { DraftStatus } from '@/types/draft';

interface DraftControlsProps {
  draftId: string;
  draftStatus: DraftStatus;
  isLeagueOwner: boolean;
  /** The last pick a coach or the clock made, which a commissioner can undo while paused. */
  lastPick?: { overall: number; playerName: string; teamName: string } | null;
  onStatusChange?: () => void;
}

/**
 * The outcome of the last pause or resume, shown beside the button. `target` is the status it
 * applies to: a pause success stays while the draft is paused, a failure while the status is
 * unchanged. When the status moves anywhere else (another commissioner acted), it is dropped.
 */
interface ActionResult {
  tone: 'success' | 'error';
  text: string;
  target: DraftStatus;
}

const FAILURE_LEADS = {
  pause: "The draft didn't pause, so the clock is still running.",
  resume: "The draft didn't resume, so it's still paused.",
  undo: "The pick wasn't undone.",
};

function failureText(action: keyof typeof FAILURE_LEADS, error: unknown): string {
  const reason = error instanceof Error ? error.message.trim() : '';
  const sentence = reason && !/[.!?]$/u.test(reason) ? `${reason}.` : reason;
  return [FAILURE_LEADS[action], sentence, 'Try again, or reload the page if it keeps happening.']
    .filter(Boolean)
    .join(' ');
}

const DraftControls = memo(function DraftControls({
  draftId,
  draftStatus,
  isLeagueOwner,
  lastPick = null,
  onStatusChange,
}: DraftControlsProps) {
  // The live status can move before the request answers, so the button names the action asked for.
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const isLoading = pendingAction !== null;
  const [isUndoing, setIsUndoing] = useState(false);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [result, setResult] = useState<ActionResult | null>(null);
  const [resultStatus, setResultStatus] = useState(draftStatus);
  if (resultStatus !== draftStatus) {
    setResultStatus(draftStatus);
    if (result && result.target !== draftStatus) setResult(null);
  }
  // A failure that lands after the status already moved no longer applies.
  if (result?.tone === 'error' && result.target !== draftStatus) setResult(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const isPaused = draftStatus === 'PAUSED';
  const actionLabel = isPaused ? 'Resume draft' : 'Pause draft';
  const statusLabel = isPaused ? 'Draft paused' : 'Owner controls';
  const statusDescription = isPaused
    ? 'The clock is stopped. Resume when you want picks and auto-picks to continue.'
    : 'Pause only if you need to intervene. This stops the live clock and all auto-pick activity.';
  const controlTone = isPaused
    ? {
        icon: 'border-warning bg-warning text-warning-foreground',
        status: 'border-warning bg-warning text-warning-foreground',
      }
    : {
        icon: 'border-product-ring bg-accent text-foreground',
        status: 'border-product-ring bg-accent text-foreground',
      };

  // Cleanup AbortController on unmount
  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const handlePauseDraft = useCallback(async () => {
    const confirmed = await confirm({
      title: 'Pause this draft?',
      description: 'All picks stop until a commissioner resumes the draft.',
      confirmLabel: 'Pause draft',
      tone: 'danger',
    });
    if (!confirmed) return;

    setResult(null);
    setPendingAction('Pausing…');
    try {
      // Create new AbortController for this request
      abortControllerRef.current = new AbortController();

      // fetchApi sends the credential and reads the server's nested error message.
      await fetchApi(`drafts/${draftId}/pause`, {
        method: 'POST',
        signal: abortControllerRef.current.signal,
      });

      setResult({
        tone: 'success',
        text: 'Draft paused. A commissioner can resume it.',
        target: 'PAUSED',
      });
      onStatusChange?.();
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return; // Request was aborted, don't show error
      }
      console.error('Error pausing draft:', error);
      setResult({ tone: 'error', text: failureText('pause', error), target: draftStatus });
    } finally {
      if (!abortControllerRef.current?.signal.aborted) {
        setPendingAction(null);
      }
      // Clear the controller reference after completion
      abortControllerRef.current = null;
    }
  }, [draftId, draftStatus, onStatusChange, confirm]);

  const handleResumeDraft = useCallback(async () => {
    const confirmed = await confirm({
      title: 'Resume this draft?',
      description: 'Picks continue from where they left off.',
      confirmLabel: 'Resume draft',
      tone: 'default',
    });
    if (!confirmed) return;

    setResult(null);
    setPendingAction('Resuming…');
    try {
      // Create new AbortController for this request
      abortControllerRef.current = new AbortController();

      // fetchApi sends the credential and reads the server's nested error message.
      await fetchApi(`drafts/${draftId}/resume`, {
        method: 'POST',
        signal: abortControllerRef.current.signal,
      });

      setResult({
        tone: 'success',
        text: 'Draft resumed. The clock is running again.',
        target: 'LIVE',
      });
      onStatusChange?.();
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        return; // Request was aborted, don't show error
      }
      console.error('Error resuming draft:', error);
      setResult({ tone: 'error', text: failureText('resume', error), target: draftStatus });
    } finally {
      if (!abortControllerRef.current?.signal.aborted) {
        setPendingAction(null);
      }
    }
  }, [draftId, draftStatus, onStatusChange, confirm]);

  const handleUndoPick = useCallback(async () => {
    if (!lastPick) return;
    const { overall, playerName, teamName } = lastPick;
    const confirmed = await confirm({
      title: `Undo pick ${overall}?`,
      description: `${playerName} goes back in the player pool, and ${teamName} picks again with a full clock when you resume. League activity shows that you undid it. ${playerName} is not put back in anyone's queue.`,
      confirmLabel: 'Undo pick',
      tone: 'danger',
    });
    if (!confirmed) return;

    setResult(null);
    setIsUndoing(true);
    try {
      await fetchApi(`drafts/${draftId}/undo-pick`, {
        method: 'POST',
        body: JSON.stringify({ overall }),
      });
      setResult({
        tone: 'success',
        text: `Pick ${overall} undone. ${teamName} picks again when you resume.`,
        target: 'PAUSED',
      });
      onStatusChange?.();
    } catch (error) {
      setResult({ tone: 'error', text: failureText('undo', error), target: 'PAUSED' });
    } finally {
      setIsUndoing(false);
    }
  }, [confirm, draftId, lastPick, onStatusChange]);

  if (!isLeagueOwner) {
    return null;
  }

  return (
    <>
      {confirmDialog}
      {(draftStatus === 'LIVE' || isPaused) && (
        <section className="w-full px-4 pt-4 max-md:pt-3 sm:px-6 lg:px-8">
          <div className="flex flex-col gap-4 border border-border bg-card px-5 py-4 text-foreground max-md:border-0 max-md:bg-transparent max-md:p-0 sm:flex-row sm:items-center sm:justify-between">
            {/* On a phone the button is enough: the room's strip shows the status, and the button asks
                before it acts. */}
            <div className="flex min-w-0 items-start gap-3 max-md:hidden">
              <div
                className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center border ${controlTone.icon}`}
              >
                <svg
                  aria-hidden="true"
                  focusable="false"
                  className="h-5 w-5"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M10 9v6m4-6v6m7-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </div>
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center rounded-cut border border-border bg-muted px-2.5 py-1 text-[0.6875rem] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
                    League owner
                  </span>
                  <span
                    className={`inline-flex items-center rounded-cut border px-2.5 py-1 text-xs font-semibold ${controlTone.status}`}
                  >
                    {statusLabel}
                  </span>
                </div>
                <div>
                  <p className="text-sm font-semibold text-foreground">{actionLabel}</p>
                  <p className="text-sm text-muted-foreground">{statusDescription}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-start gap-2 sm:items-end">
              <button
                type="button"
                onClick={isPaused ? handleResumeDraft : handlePauseDraft}
                disabled={isLoading || isUndoing}
                className={cn(
                  buttonStyles({ variant: 'primary' }),
                  'max-md:w-full',
                  !isPaused && 'max-md:border-input max-md:bg-card max-md:text-foreground'
                )}
                aria-label={actionLabel}
              >
                {isLoading ? (
                  <>
                    <Spinner size="sm" inherit />
                    {pendingAction}
                  </>
                ) : (
                  actionLabel
                )}
              </button>
              {isPaused && lastPick ? (
                <button
                  type="button"
                  onClick={handleUndoPick}
                  disabled={isLoading || isUndoing}
                  className={cn(buttonStyles({ variant: 'outline' }), 'max-md:w-full')}
                >
                  {isUndoing ? 'Undoing…' : `Undo pick ${lastPick.overall}`}
                </button>
              ) : null}
              {/* The result sits under the button that caused it. A failure stays until the next
                  try; the polite status region is always mounted so its text is announced. */}
              {result?.tone === 'error' && (
                <p role="alert" className="max-w-sm text-sm text-destructive-text sm:text-right">
                  {result.text}
                </p>
              )}
              <p
                role="status"
                className="max-w-sm text-sm text-muted-foreground empty:sr-only sm:text-right"
              >
                {result?.tone === 'success' ? result.text : null}
              </p>
            </div>
          </div>
        </section>
      )}
    </>
  );
});

export default DraftControls;
