'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { cn } from '@/lib/utils';

import { destructiveMenuItem, destructiveQuietButton } from './chatButtonStyles';

export default function SocialRemoveButton({
  label,
  onRemove,
  menu = false,
}: {
  label: string;
  onRemove: (reason: string) => Promise<void>;
  /** One line of a menu, rather than a quiet button in a row. */
  menu?: boolean;
}): React.JSX.Element {
  const { requestText, dialog } = useConfirmDialog();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleRemove(): Promise<void> {
    setError(null);
    const reason = await requestText({
      title: `Remove ${label}?`,
      description: `This removes the ${label} from the league feed and cannot be undone.`,
      inputLabel: 'Moderation reason',
      required: true,
      confirmLabel: `Remove ${label}`,
      tone: 'danger',
    });
    if (!reason) return;
    setSubmitting(true);
    try {
      await onRemove(reason);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : `Could not remove ${label}.`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <span className={cn('relative flex-wrap items-center gap-2', menu ? 'flex' : 'inline-flex')}>
      <button
        type="button"
        disabled={submitting}
        aria-haspopup="dialog"
        onClick={() => void handleRemove()}
        className={menu ? destructiveMenuItem : cn(destructiveQuietButton, 'disabled:opacity-60')}
      >
        <Trash2 className={menu ? 'size-4' : 'size-3.5'} aria-hidden="true" />
        {submitting ? 'Removing…' : `Remove ${label}`}
      </button>
      {error ? (
        <span
          role="alert"
          className={cn('text-xs font-medium text-destructive-text', menu && 'px-3 pb-2')}
        >
          {error}
        </span>
      ) : null}
      {dialog}
    </span>
  );
}
