'use client';

import React, { useEffect, useId, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Upload, X } from 'lucide-react';

import {
  alertStyles,
  badgeStyles,
  buttonStyles,
  fieldLabelStyles,
  floatingStyles,
} from '@/components/ui/controlStyles';
import { useFocusTrap } from '@/hooks/useAccessibility';
import { cn } from '@/lib/utils';
import type { DraftPlayer } from '@/types/draft';

import { parseBulkRankingNames } from './researchCsvAndImport';

export interface QueueBulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  availablePlayers: readonly DraftPlayer[];
  currentQueue: readonly string[];
  onCommitQueue: (nextQueue: string[]) => Promise<void>;
  isBusy?: boolean;
}

export function QueueBulkImportModal({
  isOpen,
  onClose,
  availablePlayers,
  currentQueue,
  onCommitQueue,
  isBusy = false,
}: QueueBulkImportModalProps): React.JSX.Element | null {
  const titleId = useId();
  const textareaId = useId();
  const dialogRef = useFocusTrap<HTMLDivElement>(isOpen);
  const [rawText, setRawText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [isOpen]);

  const parsed = useMemo(
    () => parseBulkRankingNames(rawText, availablePlayers),
    [availablePlayers, rawText]
  );

  if (!isOpen) return null;

  const handleApply = async (mode: 'replace' | 'append') => {
    if (parsed.matched.length === 0 || submitting || isBusy) return;
    setSubmitting(true);
    setError(null);

    try {
      const matchedIds = parsed.matched.map((player) => player.id);
      const nextQueue =
        mode === 'replace'
          ? matchedIds
          : [...currentQueue, ...matchedIds.filter((id) => !currentQueue.includes(id))];
      await onCommitQueue(nextQueue);
      setRawText('');
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Imported rankings could not be saved. Try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // On the body: inside the draft room's side rail, the player table is drawn over the dialog.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-0 sm:p-4"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !submitting) onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={cn(
          floatingStyles({ tone: 'light' }),
          'flex h-full max-h-full w-full max-w-xl flex-col overflow-hidden bg-card text-foreground sm:h-auto sm:max-h-[90vh]'
        )}
      >
        <header className="flex items-start justify-between gap-4 border-b border-border px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h2 id={titleId} className="heading-section text-foreground">
              Import custom rankings to queue
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Paste one player per line, or rows from a spreadsheet or an exported CSV. Rank numbers
              and clubs are ignored.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close import custom rankings dialog"
            className={cn(buttonStyles({ size: 'sm' }), 'size-11 shrink-0 px-0')}
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-6">
          <div>
            <label htmlFor={textareaId} className={fieldLabelStyles}>
              Ranked player list
            </label>
            <textarea
              id={textareaId}
              rows={7}
              value={rawText}
              onChange={(event) => setRawText(event.target.value)}
              placeholder={'1. Sam Taylor\n2. Luke Ryan\n3. Tom Green'}
              className="mt-1 w-full rounded-cut border border-input bg-field p-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>

          {rawText.trim().length > 0 ? (
            <div className="space-y-3 border border-border bg-muted p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className={badgeStyles({ tone: 'brand', size: 'xs', caps: false })}>
                  {parsed.matched.length} matched
                </span>
                {parsed.unmatched.length > 0 ? (
                  <span className={badgeStyles({ tone: 'warning', size: 'xs', caps: false })}>
                    {parsed.unmatched.length} unmatched
                  </span>
                ) : null}
                {parsed.ambiguous.length > 0 ? (
                  <span className={badgeStyles({ tone: 'warning', size: 'xs', caps: false })}>
                    {parsed.ambiguous.length} ambiguous
                  </span>
                ) : null}
                {parsed.duplicates.length > 0 ? (
                  <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
                    {parsed.duplicates.length} duplicate
                  </span>
                ) : null}
              </div>

              {parsed.matched.length > 0 ? (
                <p className="text-foreground">
                  <span className="font-semibold">Order preview:</span>{' '}
                  {parsed.matched
                    .slice(0, 8)
                    .map((player, idx) => `${idx + 1}. ${player.name}`)
                    .join(', ')}
                  {parsed.matched.length > 8 ? ` +${parsed.matched.length - 8} more` : ''}
                </p>
              ) : null}

              {parsed.unmatched.length > 0 ? (
                <p className="text-muted-foreground">
                  <span className="font-semibold text-foreground">Not found or drafted:</span>{' '}
                  {parsed.unmatched.slice(0, 6).join(', ')}
                </p>
              ) : null}

              {parsed.ambiguous.length > 0 ? (
                <p className="text-muted-foreground">
                  <span className="font-semibold text-foreground">Need full name:</span>{' '}
                  {parsed.ambiguous.slice(0, 6).join(', ')}
                </p>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <div role="alert" className={cn(alertStyles({ tone: 'error' }), 'p-3 text-sm')}>
              {error}
            </div>
          ) : null}
        </div>

        <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className={buttonStyles({ variant: 'ghost', size: 'sm', className: 'min-h-11' })}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={parsed.matched.length === 0 || submitting || isBusy}
            onClick={() => void handleApply('append')}
            className={buttonStyles({ variant: 'outline', size: 'sm', className: 'min-h-11' })}
          >
            Append ({parsed.matched.length})
          </button>
          <button
            type="button"
            disabled={parsed.matched.length === 0 || submitting || isBusy}
            onClick={() => void handleApply('replace')}
            className={buttonStyles({ variant: 'primary', size: 'sm', className: 'min-h-11' })}
          >
            <Upload className="size-4" aria-hidden="true" />
            Replace queue ({parsed.matched.length})
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
}
