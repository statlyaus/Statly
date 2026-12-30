'use client';

import { useId, useState } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { authenticatedFetch } from '@/lib/authenticatedFetch';

interface ProcessAnswer {
  processed?: number;
  results?: Array<{ status: string }>;
}

function describeRun({ processed = 0, results = [] }: ProcessAnswer): string {
  if (processed === 0) {
    return 'No claims were settled. Any claim still pending is not due yet or is on hold.';
  }
  const won = results.filter((result) => result.status === 'SUCCESSFUL').length;
  return `${processed} ${processed === 1 ? 'claim' : 'claims'} settled: ${won} awarded, ${processed - won} not awarded.`;
}

/** The commissioner's manual waiver run. The server settles due claims only, and checks the role. */
export function ProcessDueClaims({
  leagueId,
  userId,
  onProcessed,
}: {
  leagueId: string;
  userId: string;
  onProcessed: () => Promise<void>;
}): React.JSX.Element {
  const titleId = useId();
  const { confirm, dialog } = useConfirmDialog();
  const [processing, setProcessing] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  async function processDueClaims(): Promise<void> {
    const confirmed = await confirm({
      title: 'Process due claims?',
      description: 'Players move onto and off rosters straight away. This cannot be undone.',
      confirmLabel: 'Process due claims',
    });
    if (!confirmed) return;

    setProcessing(true);
    setFeedback(null);
    try {
      const response = await authenticatedFetch(
        `/api/leagues/${encodeURIComponent(leagueId)}/waivers/process`,
        { method: 'POST' },
        userId
      );
      if (response.status === 409) {
        setFeedback({
          ok: false,
          text: 'Another waiver run is under way, so this one did not start. Check the claims again in a few minutes.',
        });
        return;
      }
      if (!response.ok) throw new Error(`Waiver processing failed with ${response.status}`);
      setFeedback({ ok: true, text: describeRun((await response.json()) as ProcessAnswer) });
      await onProcessed();
    } catch (error) {
      console.error('Waiver processing failed', error);
      // A run that stops part way keeps what it settled, so the lists are read again.
      setFeedback({
        ok: false,
        text: 'The run did not finish. Claims it had not settled are still pending. Try again in a moment.',
      });
      await onProcessed();
    } finally {
      setProcessing(false);
    }
  }

  return (
    <section
      aria-labelledby={titleId}
      className="mt-4 border border-border bg-card p-4 text-card-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 md:flex-1">
          <h2 id={titleId} className="heading-card text-foreground">
            Commissioner waiver run
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Settles claims that are due now, with any other claim on the same players. Every other
            claim waits for its own run.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void processDueClaims()}
          disabled={processing}
          className={buttonStyles({ className: 'max-md:w-full' })}
        >
          {processing ? 'Processing…' : 'Process due claims'}
        </button>
      </div>
      {feedback ? (
        <p
          role={feedback.ok ? 'status' : 'alert'}
          className={alertStyles({
            tone: feedback.ok ? 'success' : 'error',
            className: 'mt-3 p-3 text-sm',
          })}
        >
          {feedback.text}
        </p>
      ) : null}
      {dialog}
    </section>
  );
}
