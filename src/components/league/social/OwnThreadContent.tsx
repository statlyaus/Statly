'use client';

import { Pencil, Trash2 } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

import { destructiveQuietButton, quietButton } from './chatButtonStyles';
import { MessageDeleteConfirm, MessageEditForm } from './OwnMessageControls';

/** The member's own post or reply: what they wrote, then Edit and Delete the way chat does them. */
export default function OwnThreadContent({
  noun,
  title,
  body,
  maxLength,
  canEdit,
  onEdit,
  onDelete,
  children,
}: {
  noun: 'post' | 'reply';
  /** A post's title, which is edited with its body. */
  title?: string;
  body: string;
  maxLength: number;
  /** False while the member is muted or has not accepted the standards. They can still delete. */
  canEdit: boolean;
  onEdit: (body: string, title: string) => Promise<void>;
  onDelete: () => Promise<void>;
  /** The body as readers see it, replaced by the form while it is edited. */
  children: ReactNode;
}): React.JSX.Element {
  const [action, setAction] = useState<'edit' | 'delete' | null>(null);
  const editRef = useRef<HTMLButtonElement>(null);
  const deleteRef = useRef<HTMLButtonElement>(null);

  // The form took the focus from its button, so it goes back there once the button is on screen.
  function close(): void {
    const from = action;
    setAction(null);
    requestAnimationFrame(() => (from === 'delete' ? deleteRef : editRef).current?.focus());
  }

  if (action === 'edit' && canEdit) {
    return (
      <MessageEditForm
        noun={noun}
        initialTitle={title}
        initialContent={body}
        maxLength={maxLength}
        onCancel={close}
        onSave={async (nextBody, nextTitle) => {
          await onEdit(nextBody, nextTitle);
          close();
        }}
      />
    );
  }

  return (
    <>
      {children}
      {action === 'delete' ? (
        <MessageDeleteConfirm noun={noun} onCancel={close} onDelete={onDelete} />
      ) : (
        <div className="mt-2 flex flex-wrap justify-end gap-2">
          {canEdit ? (
            <button
              ref={editRef}
              type="button"
              aria-label={`Edit your ${noun}`}
              onClick={() => setAction('edit')}
              className={`${quietButton} max-md:min-h-11`}
            >
              <Pencil className="size-3.5" aria-hidden="true" />
              Edit
            </button>
          ) : null}
          <button
            ref={deleteRef}
            type="button"
            aria-label={`Delete your ${noun}`}
            onClick={() => setAction('delete')}
            className={`${destructiveQuietButton} max-md:min-h-11`}
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            Delete
          </button>
        </div>
      )}
    </>
  );
}
