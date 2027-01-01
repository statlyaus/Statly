'use client';

import { Flag } from 'lucide-react';
import { useState } from 'react';

import Modal from '@/components/ui/Modal';
import { buttonStyles, fieldStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type { SocialReportReason } from '@/types/social';

import { menuItem, quietButton } from './chatButtonStyles';
import { REPORT_REASON_LABELS } from './socialReportReasons';

export default function SocialReportButton({
  label,
  onReport,
  menu = false,
}: {
  label: string;
  onReport: (reason: SocialReportReason, details?: string) => Promise<void>;
  /** One line of a menu, rather than a quiet button in a row. */
  menu?: boolean;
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
      <span role="status" className={cn('text-xs font-medium text-success', menu && 'px-3 py-2')}>
        Report submitted
      </span>
    );
  }

  return (
    <span className={cn('relative', menu ? 'flex' : 'inline-flex')}>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className={menu ? menuItem : quietButton}
      >
        <Flag className={menu ? 'size-4' : 'size-3.5'} aria-hidden="true" />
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
          // Above the chat pop-up, which covers the whole screen on a phone (z-60).
          zIndex={70}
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
                {Object.entries(REPORT_REASON_LABELS).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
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
