'use client';

import { Flag } from 'lucide-react';
import { useState } from 'react';

import Modal from '@/components/ui/Modal';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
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
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="inline-flex min-h-8 items-center gap-1 rounded-cut px-2 text-xs font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground active:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Flag className="size-3.5" aria-hidden="true" />
        Report
      </button>
      {open ? (
        <Modal
          isOpen
          onClose={() => {
            if (!submitting) setOpen(false);
          }}
          title={`Report ${label}`}
          size="sm"
          persistent={submitting}
          footer={
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void submit()}
                className={buttonStyles({ variant: 'primary' })}
              >
                {submitting ? 'Submitting…' : 'Submit report'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setOpen(false)}
                className={buttonStyles()}
              >
                Cancel
              </button>
            </div>
          }
        >
          <div className="space-y-4 py-4">
            <label className="block text-sm font-medium text-foreground">
              Reason
              <select
                value={reason}
                onChange={(event) => setReason(event.target.value as SocialReportReason)}
                className={cn(fieldStyles(), 'mt-1.5')}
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
              <p role="alert" className="text-sm font-medium text-destructive-text">
                {error}
              </p>
            ) : null}
            <label className="block text-sm font-medium text-foreground">
              Details (optional)
              <textarea
                value={details}
                onChange={(event) => setDetails(event.target.value)}
                maxLength={2000}
                rows={3}
                className={cn(fieldStyles({ size: 'area' }), 'mt-1.5 resize-y')}
              />
            </label>
          </div>
        </Modal>
      ) : null}
    </span>
  );
}
