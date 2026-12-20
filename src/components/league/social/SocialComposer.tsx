'use client';

import { RotateCcw, SendHorizontal, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

import { Spinner } from '@/components/ui/Spinner';
import type { SocialMention } from '@/types/social';

import type { SocialComposerDraftScope } from './socialComposerDraft';
import { useMentionPicker } from './useMentionPicker';
import { useSocialComposer } from './useSocialComposer';

interface SocialComposerProps {
  label: string;
  placeholder: string;
  submitLabel: string;
  maxLength: number;
  onSubmit: (value: string, idempotencyKey: string) => Promise<void> | void;
  onDismissError?: () => void;
  submitOnEnter?: boolean;
  disabled?: boolean;
  pending?: boolean;
  error?: string | null;
  initialValue?: string;
  compact?: boolean;
  leadingAction?: ReactNode;
  draftScope?: SocialComposerDraftScope;
  /** League chat: who `@` can mention. Picked names are sent as `<@memberId>` tokens. */
  mentionMembers?: readonly SocialMention[];
}

export default function SocialComposer({
  label,
  placeholder,
  submitLabel,
  maxLength,
  onSubmit,
  onDismissError,
  submitOnEnter = false,
  disabled = false,
  pending = false,
  error,
  initialValue = '',
  compact = false,
  leadingAction,
  draftScope,
  mentionMembers,
}: SocialComposerProps): React.JSX.Element {
  const inputId = useId();
  const helpId = `${inputId}-help`;
  const errorId = `${inputId}-error`;
  const statusId = `${inputId}-status`;
  const mentionCodecRef = useRef({
    encode: (text: string) => text,
    reset: () => {},
  });

  const {
    inputRef,
    value,
    announcement,
    online,
    finePointer,
    isSubmitting,
    visibleError,
    hasFailure,
    canSubmit,
    handleSubmit,
    handleKeyDown,
    handleValueChange,
    dismissError,
  } = useSocialComposer({
    maxLength,
    onSubmit: async (submittedValue, idempotencyKey) => {
      await onSubmit(mentionCodecRef.current.encode(submittedValue), idempotencyKey);
      mentionCodecRef.current.reset();
    },
    onDismissError,
    submitOnEnter,
    disabled,
    pending,
    error,
    initialValue,
    compact,
    draftScope,
  });

  const mention = useMentionPicker({
    members: mentionMembers,
    value,
    onValueChange: handleValueChange,
    inputRef,
  });

  useLayoutEffect(() => {
    mentionCodecRef.current = { encode: mention.encode, reset: mention.reset };
  });
  const showCounter = value.length >= Math.min(800, maxLength);
  const counterTone =
    value.length >= maxLength
      ? 'font-semibold text-destructive-text'
      : value.length >= Math.min(950, maxLength)
        ? 'font-semibold text-warning-text'
        : 'text-muted-foreground';
  const sendLabel = isSubmitting
    ? 'Sending message'
    : hasFailure
      ? 'Retry sending message'
      : !online
        ? 'Sending unavailable while offline'
        : submitLabel;
  const submitButtonTone = isSubmitting
    ? 'cursor-wait border-product-ring bg-product-accent text-product-accent-foreground'
    : hasFailure
      ? 'border-destructive bg-card text-destructive-text hover:bg-destructive-soft active:bg-destructive-soft'
      : 'border-product-ring bg-product-accent text-product-accent-foreground hover:border-product-ring hover:bg-product-accent/90 active:border-product-ring active:bg-product-accent/90 disabled:border-border disabled:bg-muted disabled:text-muted-foreground';

  return (
    <form className="relative space-y-2" onSubmit={handleSubmit}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      {mention.listbox}
      <div
        className={
          compact
            ? `flex min-h-14 items-end gap-0.5 rounded-cut border bg-card p-1.5 transition-colors focus-within:ring-2 focus-within:ring-ring/30 ${
                visibleError
                  ? 'border-destructive focus-within:border-destructive'
                  : 'border-border focus-within:border-foreground'
              }`
            : undefined
        }
      >
        {compact && leadingAction ? (
          <div className="flex min-h-11 shrink-0 items-center">{leadingAction}</div>
        ) : null}
        <textarea
          ref={inputRef}
          id={inputId}
          value={value}
          {...mention.inputProps}
          onChange={(event) => {
            handleValueChange(event.target.value);
            mention.trackCaret(event.target);
          }}
          onKeyDown={(event) => {
            if (mention.handleKeyDown(event)) return;
            handleKeyDown(event);
          }}
          placeholder={placeholder}
          maxLength={maxLength}
          rows={compact ? 1 : submitOnEnter ? 3 : 6}
          disabled={disabled}
          readOnly={isSubmitting}
          aria-invalid={Boolean(visibleError)}
          aria-describedby={`${helpId} ${statusId}${visibleError ? ` ${errorId}` : ''}`}
          className={
            compact
              ? 'block min-h-11 max-h-24 min-w-0 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-2 py-3 text-sm leading-5 text-foreground outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground'
              : 'block w-full resize-y rounded-cut border border-border bg-card px-3 py-2 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-product-ring focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground'
          }
        />
        <button
          type="submit"
          disabled={!canSubmit}
          aria-label={compact ? sendLabel : undefined}
          className={`inline-flex shrink-0 items-center justify-center border font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed ${
            compact ? 'size-11 rounded-cut' : 'min-h-11 rounded-cut px-4 text-sm'
          } ${submitButtonTone}`}
        >
          {compact ? (
            isSubmitting ? (
              <Spinner size="sm" inherit />
            ) : hasFailure ? (
              <RotateCcw className="size-4" aria-hidden="true" />
            ) : (
              <SendHorizontal className="size-4" aria-hidden="true" />
            )
          ) : isSubmitting ? (
            'Sending…'
          ) : hasFailure ? (
            'Retry'
          ) : (
            submitLabel
          )}
        </button>
      </div>

      <p id={helpId} className="sr-only">
        {submitOnEnter && finePointer
          ? 'Enter to send. Shift plus Enter inserts a new line. '
          : 'Use the send button to submit. '}
        {value.length.toLocaleString('en-AU')} of {maxLength.toLocaleString('en-AU')} characters
        used.
      </p>
      <p id={statusId} aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {showCounter ? (
        <p
          aria-hidden="true"
          className={`pointer-events-none absolute -top-5 right-1 text-xs tabular-nums ${counterTone}`}
        >
          {value.length.toLocaleString('en-AU')} / {maxLength.toLocaleString('en-AU')}
          {value.length >= maxLength ? ' · Limit reached' : ''}
        </p>
      ) : null}

      {!online ? (
        <p role="status" className="px-1 text-xs font-medium text-muted-foreground">
          You’re offline. Your draft is saved and sending is unavailable.
        </p>
      ) : null}

      {visibleError ? (
        <div
          id={errorId}
          role="alert"
          className="flex items-start justify-between gap-2 border border-destructive bg-destructive-soft px-3 py-2"
        >
          <p className="text-sm font-medium text-destructive-text">{visibleError}</p>
          <button
            type="button"
            onClick={dismissError}
            className="inline-flex size-11 shrink-0 items-center justify-center rounded-cut text-destructive-text transition-colors hover:bg-card active:bg-destructive-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Dismiss send error"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </form>
  );
}
