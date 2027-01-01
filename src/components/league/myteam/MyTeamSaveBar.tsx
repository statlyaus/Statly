'use client';

import { useEffect, useRef } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import type { MyTeamPanelState } from './LeagueMyTeamPanel';

/** Bar along the foot of the screen to confirm or discard unconfirmed lineup changes. */
export function MyTeamSaveBar({ team }: { team: MyTeamPanelState }) {
  const { assignments, saveState, round, changeCount, handleDiscard, save } = team;
  const confirmRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // The button was off while the save ran, which dropped the keyboard's place.
    if (saveState.kind === 'error' && document.activeElement === document.body) {
      confirmRef.current?.focus({ preventScroll: true });
    }
  }, [saveState]);

  return (
    <>
      {/* Room to scroll the last rows clear of the bar. */}
      <div aria-hidden="true" className="h-20 max-sm:h-28 print:hidden" />
      <div
        role="region"
        aria-label="Unconfirmed changes"
        // Lifts the chat button above the bar, which runs the full width of the page.
        data-page-bar=""
        className="fixed inset-x-0 bottom-[var(--bottom-edge)] z-30 border-t-2 border-product-ring bg-card px-4 shadow-hard sm:px-6 lg:px-8 print:hidden"
      >
        <div className="mx-auto flex min-h-[4.5rem] max-w-[var(--app-shell-max-width)] flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5">
          <div className="min-w-0">
            <p className="font-semibold text-foreground">
              {changeCount} {changeCount === 1 ? 'change' : 'changes'} to confirm
            </p>
            {saveState.kind === 'error' ? (
              <p role="alert" className="text-xs font-semibold text-destructive-text">
                Not saved: {saveState.message}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Round {round} keeps its current team until you confirm.
              </p>
            )}
          </div>
          <div className="flex gap-2 max-sm:w-full max-sm:*:flex-1">
            <button
              type="button"
              onClick={handleDiscard}
              disabled={saveState.kind === 'saving'}
              className={buttonStyles()}
            >
              Discard
            </button>
            <button
              ref={confirmRef}
              type="button"
              onClick={() => void save(assignments)}
              disabled={saveState.kind === 'saving'}
              className={buttonStyles({ variant: 'primary' })}
            >
              {saveState.kind === 'saving' ? (
                <>
                  <Spinner size="sm" inherit />
                  Saving…
                </>
              ) : (
                'Confirm lineup'
              )}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
