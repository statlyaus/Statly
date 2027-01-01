'use client';

import { useEffect, useRef } from 'react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { Spinner } from '@/components/ui/Spinner';
import type { MyTeamPanelState } from './LeagueMyTeamPanel';

/** Sticky bar to confirm or discard unconfirmed lineup changes. */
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
    <div
      role="region"
      aria-label="Unconfirmed changes"
      className="sticky bottom-[calc(0.75rem+var(--bottom-edge))] z-20 md:mr-16 flex flex-wrap items-center justify-between gap-3 border-2 border-product-ring bg-card px-4 py-3"
    >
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
      <div className="flex gap-2">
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
  );
}
