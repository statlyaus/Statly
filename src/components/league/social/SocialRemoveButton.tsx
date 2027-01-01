'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { focusOutline } from '@/components/ui/controlStyles';

export default function SocialRemoveButton({
  label,
  onRemove,
}: {
  label: string;
  onRemove: (reason: string) => Promise<void>;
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
    <span className="relative inline-flex items-center gap-2">
      <button
        type="button"
        disabled={submitting}
        aria-haspopup="dialog"
        onClick={() => void handleRemove()}
        className={`inline-flex min-h-8 items-center max-md:min-h-11 gap-1 rounded-cut px-2 text-xs font-medium text-destructive-text transition-colors hover:bg-muted active:bg-accent ${focusOutline} disabled:opacity-60`}
      >
        <Trash2 className="size-3.5" aria-hidden="true" />
        {submitting ? 'Removing…' : `Remove ${label}`}
      </button>
      {error ? (
        <span role="alert" className="text-xs font-medium text-destructive-text">
          {error}
        </span>
      ) : null}
      {dialog}
    </span>
  );
}
