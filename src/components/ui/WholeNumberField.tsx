'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { wholeNumberError } from '@/lib/wholeNumberEntry';

type WholeNumberValue =
  | { optional?: false; value: number; onValueChange: (value: number) => void }
  | {
      /** An empty box is allowed and means null. */
      optional: true;
      value: number | null;
      onValueChange: (value: number | null) => void;
    };

export type WholeNumberFieldProps = WholeNumberValue & {
  id: string;
  label: ReactNode;
  min: number;
  max?: number;
  disabled?: boolean;
  placeholder?: string;
  hint?: ReactNode;
  /** Told when the box's error appears or clears, so the form can hold its Save button. */
  onErrorChange?: (id: string, error: string | null) => void;
  className?: string;
  labelClassName?: string;
  inputClassName: string;
};

/**
 * A number box that keeps what was typed (style guide, Fields). Only a whole number in range reaches
 * the form; anything else stays in the box with a message beside it saying what to enter. A new
 * value from outside (settings loading, the box being switched off) replaces the typed text.
 */
export function WholeNumberField(props: WholeNumberFieldProps) {
  const { id, label, min, max, optional, value, disabled, hint, onErrorChange } = props;
  const [draft, setDraft] = useState(value === null ? '' : String(value));
  const [synced, setSynced] = useState({ value, disabled });
  if (synced.value !== value || synced.disabled !== disabled) {
    setSynced({ value, disabled });
    setDraft(value === null ? '' : String(value));
  }

  // A switched-off box cannot be fixed, so it never holds the form.
  const error = disabled ? null : wholeNumberError(draft, { min, max, optional });
  useEffect(() => onErrorChange?.(id, error), [onErrorChange, id, error]);
  useEffect(() => () => onErrorChange?.(id, null), [onErrorChange, id]);

  const handleChange = (typed: string) => {
    setDraft(typed);
    if (wholeNumberError(typed, { min, max, optional })) return;
    if (props.optional && typed.trim() === '') {
      setSynced({ value: null, disabled });
      props.onValueChange(null);
      return;
    }
    const next = Number(typed.trim());
    setSynced({ value: next, disabled });
    props.onValueChange(next);
  };

  const describedBy =
    [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') ||
    undefined;

  return (
    <div className={props.className ?? 'flex flex-col gap-2'}>
      <label htmlFor={id} className={props.labelClassName ?? 'text-sm font-medium text-foreground'}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        step={1}
        placeholder={props.placeholder}
        disabled={disabled}
        value={draft}
        onChange={(event) => handleChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={`${props.inputClassName} aria-[invalid=true]:border-destructive`}
      />
      {hint ? (
        <span id={`${id}-hint`} className="text-xs font-normal text-muted-foreground">
          {hint}
        </span>
      ) : null}
      {error ? (
        <span id={`${id}-error`} className="text-sm font-medium text-destructive-text">
          {error}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Which number boxes in a form are showing an error. Pass `reportFieldError` to each box's
 * `onErrorChange` and hold the form's Save button while `hasFieldErrors` is true.
 */
export function useFieldErrors() {
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(() => new Set());
  const reportFieldError = useCallback((id: string, error: string | null) => {
    setInvalid((current) => {
      if (Boolean(error) === current.has(id)) return current;
      const next = new Set(current);
      if (error) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);
  return { hasFieldErrors: invalid.size > 0, reportFieldError };
}
