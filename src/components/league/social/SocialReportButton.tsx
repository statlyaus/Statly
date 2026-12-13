'use client';

import { Flag } from 'lucide-react';
import { useState } from 'react';

import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import type { SocialReportReason } from '@/types/social';

export default function SocialReportButton({
  label,
  onReport,
}: {
  label: string;
  onReport: (reason: SocialReportReason, details?: string) => Promise<void>;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<SocialReportReason>('harassment');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(): Promise<void> {
    setSubmitting(true);
    setError(null);
    try {
      await onReport(reason, details.trim() || undefined);
      setSubmitted(true);
      setOpen(false);
    } catch (reportError) {
      setError(reportError instanceof Error ? reportError.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  }

  if (submitted) {
    return (
      <span role="status" className="text-xs font-medium text-success">
        Report submitted
      </span>
    );
  }

  return (
    <span className="relative inline-flex">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger className="inline-flex min-h-8 items-center gap-1 rounded-cut px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <Flag className="size-3.5" aria-hidden="true" />
          Report
        </PopoverTrigger>
        <PopoverContent
          align="end"
          aria-label={`Report ${label}`}
          className="w-72 min-w-0 p-3 text-foreground"
        >
          <span className="block text-sm font-semibold">Report {label}</span>
          <label className="mt-2 block text-xs font-medium">
            Reason
            <select
              value={reason}
              onChange={(event) => setReason(event.target.value as SocialReportReason)}
              className={cn(fieldStyles(), 'mt-1 block')}
            >
              <option value="harassment">Harassment</option>
              <option value="hate">Hateful content</option>
              <option value="spam">Spam</option>
              <option value="threats">Threats</option>
              <option value="unsafe-link">Unsafe link</option>
              <option value="other">Other</option>
            </select>
          </label>
          {error ? (
            <span role="alert" className="mt-2 block text-xs font-medium text-destructive-text">
              {error}
            </span>
          ) : null}
          <label className="mt-2 block text-xs font-medium">
            Details (optional)
            <textarea
              value={details}
              onChange={(event) => setDetails(event.target.value)}
              maxLength={2000}
              rows={3}
              className={cn(fieldStyles({ size: 'area' }), 'mt-1 block min-h-20 resize-y')}
            />
          </label>
          <span className="mt-3 flex gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void submit()}
              className={buttonStyles({ variant: 'primary', size: 'sm' })}
            >
              {submitting ? 'Submitting…' : 'Submit report'}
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
