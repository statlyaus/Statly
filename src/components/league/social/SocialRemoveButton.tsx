'use client';

import { Trash2 } from 'lucide-react';
import { useState } from 'react';

import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export default function SocialRemoveButton({
  label,
  onRemove,
}: {
  label: string;
  onRemove: (reason: string) => Promise<void>;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(): Promise<void> {
    const normalizedReason = reason.trim();
    if (!normalizedReason) {
      setError('Add a reason for the moderation record.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onRemove(normalizedReason);
      setOpen(false);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : `Could not remove ${label}.`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <span className="relative inline-flex">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className="inline-flex min-h-8 items-center gap-1 rounded-cut px-2 text-xs font-medium text-destructive-text transition-colors hover:bg-destructive-soft active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Trash2 className="size-3.5" aria-hidden="true" />
          Remove
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label={`Remove ${label}`}
          className="w-72 min-w-0 p-3 text-foreground"
        >
          <span className="block text-sm font-semibold">Remove {label}</span>
          <label className="mt-2 block text-xs font-medium">
            Moderation reason
            <textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={2000}
              rows={3}
              required
              className={cn(fieldStyles({ size: 'area' }), 'mt-1 block min-h-20 resize-y')}
            />
          </label>
          {error ? (
            <span role="alert" className="mt-2 block text-xs font-medium text-destructive-text">
              {error}
            </span>
          ) : null}
          <span className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submit()}
              className={buttonStyles({ variant: 'danger', size: 'sm' })}
            >
              {submitting ? 'Removing…' : 'Confirm removal'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setOpen(false)}
              className={buttonStyles({ size: 'sm' })}
            >
              Cancel
            </button>
          </span>
        </PopoverContent>
      </Popover>
    </span>
  );
}
