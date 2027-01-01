'use client';

import { ArrowUp, RotateCcw, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';

import { Spinner } from '@/components/ui/Spinner';
import { alertStyles, fieldStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { SocialMention } from '@/types/social';

import EmojiPicker from './EmojiPicker';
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
  /** Chat: an emoji button, on a computer only. */
  emoji?: boolean;
  draftScope?: SocialComposerDraftScope;
  /** League chat: who `@` can mention. Picked names are sent as `<@memberId>` tokens. */
  mentionMembers?: readonly SocialMention[];
  /** `onSubmit` only takes the message; the conversation shows and announces how sending goes. */
  queued?: boolean;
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
  emoji = false,
  draftScope,
  mentionMembers,
  queued = false,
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
    queued,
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
      ? 'border-destructive bg-card text-destructive-text hover:bg-muted active:bg-muted'
      : 'border-product-ring bg-product-accent text-product-accent-foreground hover:border-product-ring hover:bg-product-accent/90 active:border-product-ring active:bg-product-accent/90 disabled:text-muted-foreground';

  // Inside the message box an empty send button is a plain icon: a dashed edge there is a box in a box.
  const idleSendTone = isSubmitting
    ? ''
    : compact
      ? 'disabled:border-transparent disabled:bg-transparent'
      : 'disabled:border-dashed disabled:border-muted-foreground disabled:bg-muted';

  const emojiButton = emoji ? (
    <EmojiPicker
      disabled={disabled || isSubmitting}
      onSelect={(picked) => mention.insert(picked, maxLength)}
    />
  ) : null;

  const submitButton = (
    <button
      type="submit"
      disabled={!canSubmit}
      aria-label={compact ? sendLabel : undefined}
      className={`inline-flex shrink-0 items-center justify-center font-semibold transition-colors ${focusOutline} disabled:cursor-not-allowed ${
        // The filled circle is 36px inside a 44px target, clear of the message box's edge.
        compact
          ? 'size-11 rounded-full border-4 !border-transparent bg-clip-padding'
          : 'min-h-11 rounded-cut border-2 px-4 text-sm'
      } ${submitButtonTone} ${idleSendTone}`}
    >
      {compact ? (
        isSubmitting ? (
          <Spinner size="sm" inherit />
        ) : hasFailure ? (
          <RotateCcw className="size-4" aria-hidden="true" />
        ) : (
          <ArrowUp className="size-5" strokeWidth={2.5} aria-hidden="true" />
        )
      ) : isSubmitting ? (
        'Sending…'
      ) : hasFailure ? (
        'Retry'
      ) : (
        submitLabel
      )}
    </button>
  );

  return (
    <form className="relative space-y-2" onSubmit={handleSubmit}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      {mention.listbox}
      <div
        className={
          compact
            ? `flex min-h-12 items-end gap-0.5 rounded-3xl border bg-field p-0.5 transition-colors focus-within:outline-2 focus-within:outline-solid focus-within:outline-ring focus-within:-outline-offset-1 ${
                visibleError
                  ? 'border-destructive focus-within:border-destructive'
                  : 'border-input focus-within:border-primary'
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
              ? 'block min-h-11 max-h-24 min-w-0 flex-1 resize-none overflow-y-auto border-0 bg-transparent px-3 py-3 text-sm leading-5 text-field-foreground outline-none placeholder:text-field-placeholder disabled:cursor-not-allowed disabled:bg-muted disabled:text-field-placeholder'
              : cn(fieldStyles({ size: 'area' }), 'block resize-y')
          }
        />
        {!compact && (leadingAction || emojiButton) ? (
          <div className="mt-2 flex items-center gap-2">
            {leadingAction}
            {emojiButton}
            {submitButton}
          </div>
        ) : (
          <>
            {emojiButton}
            {submitButton}
          </>
        )}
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
          className={alertStyles({
            tone: 'error',
            className: 'flex items-start justify-between gap-2 px-3 py-2',
          })}
        >
          <p className="text-sm font-medium text-destructive-text">{visibleError}</p>
          <button
            type="button"
            onClick={dismissError}
            className={`inline-flex size-11 shrink-0 items-center justify-center rounded-cut text-destructive-text transition-colors hover:bg-muted active:bg-accent ${focusOutline}`}
            aria-label="Dismiss send error"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </form>
  );
}
