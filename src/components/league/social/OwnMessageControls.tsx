'use client';

import { useEffect, useId, useRef, useState } from 'react';

import { buttonStyles, fieldStyles, focusOutline } from '@/components/ui/controlStyles';
import { isImeComposing } from '@/lib/imeComposing';
import { cn } from '@/lib/utils';

export type OwnContentNoun = 'message' | 'post' | 'reply';

/**
 * Inline editor for the member's own words. In chat, Enter saves and Shift+Enter breaks the line; a
 * post or a reply is written with line breaks, so there Enter breaks too. Escape cancels.
 */
export function MessageEditForm({
  noun = 'message',
  initialTitle,
  initialContent,
  maxLength,
  onSave,
  onCancel,
}: {
  noun?: OwnContentNoun;
  /** A post's title. Leave it out for words that have none. */
  initialTitle?: string;
  initialContent: string;
  maxLength: number;
  onSave: (content: string, title: string) => Promise<void>;
  onCancel: () => void;
}): React.JSX.Element {
  const [title, setTitle] = useState(initialTitle ?? '');
  const [content, setContent] = useState(initialContent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const trimmed = content.trim();
  const trimmedTitle = title.trim();
  const complete = Boolean(trimmed) && (initialTitle === undefined || Boolean(trimmedTitle));

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }, []);

  async function save(): Promise<void> {
    if (saving || !complete) return;
    if (trimmed === initialContent.trim() && trimmedTitle === (initialTitle ?? '').trim()) {
      onCancel();
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(trimmed, trimmedTitle);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Could not save your edit.');
      setSaving(false);
    }
  }

  return (
    <form
      className="mt-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {initialTitle !== undefined ? (
        <>
          <label className="text-sm font-medium text-foreground" htmlFor={titleId}>
            Post title
          </label>
          <input
            id={titleId}
            value={title}
            maxLength={150}
            disabled={saving}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              onCancel();
            }}
            className={fieldStyles({ className: 'mb-2 mt-1' })}
          />
        </>
      ) : null}
      <label className="sr-only" htmlFor={inputId}>
        Edit your {noun}
      </label>
      <textarea
        id={inputId}
        ref={inputRef}
        enterKeyHint={noun === 'message' ? 'done' : 'enter'}
        value={content}
        maxLength={maxLength}
        rows={noun === 'message' ? 2 : 4}
        disabled={saving}
        onChange={(event) => setContent(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          } else if (
            noun === 'message' &&
            event.key === 'Enter' &&
            !event.shiftKey &&
            !isImeComposing(event)
          ) {
            event.preventDefault();
            void save();
          }
        }}
        className={`block w-full resize-y rounded-cut border border-border bg-card px-2 py-1.5 text-sm text-foreground focus-visible:border-product-ring ${focusOutline}`}
      />
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-destructive-text">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex justify-end gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={onCancel}
          className={buttonStyles({ size: 'sm' })}
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !complete}
          className={buttonStyles({ variant: 'primary', size: 'sm' })}
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </form>
  );
}

/** Inline confirmation before the member deletes their own words. */
export function MessageDeleteConfirm({
  noun = 'message',
  onDelete,
  onCancel,
}: {
  noun?: OwnContentNoun;
  onDelete: () => Promise<void>;
  onCancel: () => void;
}): React.JSX.Element {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => cancelRef.current?.focus(), []);

  // Focus starts on Cancel and stays on these two buttons, so Escape is handled on them.
  const cancelOnEscape = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    }
  };

  async function confirm(): Promise<void> {
    setDeleting(true);
    setError(null);
    try {
      await onDelete();
    } catch (deleteError) {
      setError(
        deleteError instanceof Error ? deleteError.message : `Could not delete your ${noun}.`
      );
      setDeleting(false);
    }
  }

  return (
    <div
      role="group"
      aria-label={`Delete your ${noun}`}
      className={cn(
        'bg-card p-2',
        noun === 'message' ? 'w-72 max-w-full' : 'mt-2 border border-border'
      )}
    >
      <p className="text-sm text-foreground">
        Delete this {noun}? The league will see “{noun[0].toUpperCase() + noun.slice(1)} removed”.
        {noun === 'post' ? ' Its replies stay.' : null}
      </p>
      {error ? (
        <p role="alert" className="mt-1 text-xs font-medium text-destructive-text">
          {error}
        </p>
      ) : null}
      <div className="mt-2 flex justify-end gap-2">
        <button
          ref={cancelRef}
          type="button"
          disabled={deleting}
          onClick={onCancel}
          onKeyDown={cancelOnEscape}
          className={buttonStyles({ size: 'sm' })}
        >
          Cancel
        </button>
        <button
          type="button"
          disabled={deleting}
          onClick={() => void confirm()}
          onKeyDown={cancelOnEscape}
          className={buttonStyles({ variant: 'danger', size: 'sm' })}
        >
          {deleting ? 'Deleting…' : 'Delete'}
        </button>
      </div>
    </div>
  );
}
