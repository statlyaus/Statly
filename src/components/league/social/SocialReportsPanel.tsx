'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { alertStyles, badgeStyles, buttonStyles } from '@/components/ui/controlStyles';
import { EmptyState } from '@/components/ui/EmptyState';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type {
  SocialReportCase,
  SocialReportCaseList,
  SocialReportPlace,
  SocialReportState,
} from '@/types/social';

import GiphyMessageMedia from './GiphyMessageMedia';
import { REPORT_REASON_LABELS } from './socialReportReasons';

const PLACE: Record<SocialReportPlace, { title: string; noun: string }> = {
  'league-chat': { title: 'League chat message', noun: 'message' },
  'direct-message': { title: 'Direct message', noun: 'message' },
  group: { title: 'Group message', noun: 'message' },
  post: { title: 'Post', noun: 'post' },
  reply: { title: 'Reply', noun: 'reply' },
  coach: { title: 'Coach', noun: 'coach' },
};

const STATE_LABEL: Record<SocialReportState, string | null> = {
  unchanged: null,
  edited: 'Edited since',
  'deleted-by-author': 'Deleted by the author',
  removed: 'Already taken down',
};

type Decision = 'remove' | 'dismiss';

class ReportRequestError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function readData<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as {
    data?: T;
    error?: { message?: string };
  } | null;
  if (!response.ok || body?.data === undefined) {
    throw new ReportRequestError(
      body?.error?.message ?? 'Check your connection and try again.',
      response.status
    );
  }
  return body.data;
}

function formatReportedAt(iso: string): string {
  return new Date(iso).toLocaleString('en-AU', {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** The commissioners' list of reported messages, posts and replies, each to remove or dismiss. */
export default function SocialReportsPanel({
  leagueId,
  currentUserId,
}: {
  leagueId: string;
  currentUserId: string;
}): React.JSX.Element {
  const url = `/api/leagues/${encodeURIComponent(leagueId)}/social/reports`;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [cases, setCases] = useState<SocialReportCase[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const list = await readData<SocialReportCaseList>(
        await authenticatedFetch(url, {}, currentUserId)
      );
      setCases(list.cases);
    } catch {
      // Never leave an old list up as if it were current.
      setCases(null);
      setFailed(true);
    }
  }, [url, currentUserId]);

  useEffect(() => {
    void load();
  }, [load]);

  /** The case that was acted on leaves the page, so focus goes to the heading above the list. */
  function announce(message: string): void {
    setNotice(message);
    headingRef.current?.focus();
  }

  async function decide(item: SocialReportCase, action: Decision): Promise<void> {
    setNotice('');
    try {
      await readData(
        await authenticatedFetch(
          `${url}/resolve`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contentType: item.contentType,
              contentId: item.contentId,
              action,
            }),
          },
          currentUserId
        )
      );
    } catch (error) {
      // Someone got there first: say so and show the list as it is now.
      if (error instanceof ReportRequestError && (error.status === 409 || error.status === 404)) {
        announce(error.status === 404 ? 'That report is no longer open.' : error.message);
        await load();
        return;
      }
      throw error;
    }
    setCases(
      (current) =>
        current?.filter(
          (other) => other.contentType !== item.contentType || other.contentId !== item.contentId
        ) ?? null
    );
    const { noun } = PLACE[item.place];
    if (action === 'remove') announce(`${capitalise(noun)} removed and its reports closed.`);
    else if (isGone(item) || item.place === 'coach') announce('Report closed.');
    else announce(`Report dismissed. The ${noun} stays up.`);
  }

  return (
    <section aria-labelledby="social-reports-title" className="space-y-4">
      <div>
        <h1
          id="social-reports-title"
          ref={headingRef}
          tabIndex={-1}
          className="heading-page text-foreground outline-none"
        >
          Reports
        </h1>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Messages, posts and coaches that have been reported. Only commissioners see this page, and
          the coach who wrote something is not told who reported it.
        </p>
      </div>
      <p role="status" className="text-sm font-medium text-foreground">
        {notice}
      </p>
      {failed ? (
        <div role="alert" className={`space-y-3 p-4 text-sm ${alertStyles({ tone: 'error' })}`}>
          <p>Reports could not load. Nothing has changed. Check your connection and try again.</p>
          <button
            type="button"
            className={buttonStyles({ size: 'sm' })}
            onClick={() => void load()}
          >
            Try again
          </button>
        </div>
      ) : cases === null ? (
        <p role="status" className="text-sm text-muted-foreground">
          Loading reports…
        </p>
      ) : cases.length === 0 ? (
        <EmptyState message="No reports to review. When a coach reports a message or post, it shows up here." />
      ) : (
        <ul className="space-y-4">
          {cases.map((item) => (
            <li key={`${item.contentType}:${item.contentId}`}>
              <ReportCard item={item} onDecide={(action) => decide(item, action)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function isGone(item: SocialReportCase): boolean {
  return item.state === 'deleted-by-author' || item.state === 'removed';
}

function ReportCard({
  item,
  onDecide,
}: {
  item: SocialReportCase;
  onDecide: (action: Decision) => Promise<void>;
}): React.JSX.Element {
  const titleId = useId();
  const errorRef = useRef<HTMLParagraphElement>(null);
  const { confirm, dialog } = useConfirmDialog();
  const [pending, setPending] = useState<Decision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { title, noun } = PLACE[item.place];
  const stateLabel = STATE_LABEL[item.state];
  // There is nothing here to take down; a coach is removed in league settings.
  const isCoach = item.place === 'coach';
  const gone = isGone(item) || isCoach;

  // The buttons were disabled while the request ran, which drops their focus.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  async function run(action: Decision): Promise<void> {
    if (action === 'remove') {
      const confirmed = await confirm({
        title: `Remove this ${noun}?`,
        description: `Everyone who can see it will see that the ${noun} was removed. This cannot be undone.`,
        confirmLabel: `Remove ${noun}`,
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    setError(null);
    setPending(action);
    try {
      await onDecide(action);
    } catch (decisionError) {
      const reason =
        decisionError instanceof ReportRequestError
          ? decisionError.message
          : 'Check your connection and try again.';
      setError(
        `${action === 'remove' ? `The ${noun} was not removed` : 'The report was not closed'}. ${reason}`
      );
    } finally {
      setPending(null);
    }
  }

  const from = <span className="sr-only"> from {item.authorName}</span>;
  return (
    <article
      aria-labelledby={titleId}
      aria-busy={pending !== null || undefined}
      className="space-y-4 border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={titleId} className="heading-card min-w-0 break-words text-foreground">
          {isCoach ? `${title}: ${item.authorName}` : `${title} from ${item.authorName}`}
        </h2>
        {stateLabel ? <span className={badgeStyles({ caps: false })}>{stateLabel}</span> : null}
      </div>

      {item.copies.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          The {noun} is gone and no copy of it was kept.
        </p>
      ) : (
        item.copies.map((copy, index) => (
          <figure key={index} className="space-y-1">
            {item.copies.length > 1 ? (
              <figcaption className="text-xs text-muted-foreground">
                {index === 0 ? 'When first reported' : 'Reported again after an edit'}
              </figcaption>
            ) : null}
            <blockquote className="border-l-2 border-border pl-3">
              {copy.title ? (
                <p className="break-words text-sm font-semibold text-foreground">{copy.title}</p>
              ) : null}
              {/* Plain text: a reported link must not be one click away. */}
              <p className="whitespace-pre-wrap break-words text-sm leading-6 text-foreground">
                {copy.text}
              </p>
              {copy.gif ? <GiphyMessageMedia gif={copy.gif} /> : null}
            </blockquote>
          </figure>
        ))
      )}

      <div>
        <h3 className="text-sm font-semibold text-foreground">
          {item.reports.length === 1 ? 'One report' : `${item.reports.length} reports`}
        </h3>
        <ul className="mt-1 space-y-2">
          {item.reports.map((report) => (
            <li key={report.id} className="text-sm text-foreground">
              {REPORT_REASON_LABELS[report.reason]}
              <span className="text-muted-foreground">
                {report.reporterName ? ` · ${report.reporterName}` : ''} ·{' '}
                <time dateTime={report.reportedAt}>{formatReportedAt(report.reportedAt)}</time>
              </span>
              {report.details ? (
                <p className="whitespace-pre-wrap break-words text-muted-foreground">
                  {report.details}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      {isCoach ? (
        <p className="text-sm text-muted-foreground">
          The name above is their team when they were reported. To remove a coach, go to league
          settings.
        </p>
      ) : null}

      {error ? (
        <p
          ref={errorRef}
          role="alert"
          tabIndex={-1}
          className="text-sm font-medium text-destructive-text outline-none"
        >
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {gone ? null : (
          <button
            type="button"
            aria-haspopup="dialog"
            disabled={pending !== null}
            onClick={() => void run('remove')}
            className={buttonStyles({ variant: 'danger' })}
          >
            {pending === 'remove' ? 'Removing…' : `Remove ${noun}`}
            {from}
          </button>
        )}
        <button
          type="button"
          disabled={pending !== null}
          onClick={() => void run('dismiss')}
          className={buttonStyles()}
        >
          {pending === 'dismiss' ? 'Closing…' : gone ? 'Close report' : 'Dismiss report'}
          <span className="sr-only">
            {' '}
            about the {noun}
            {from}
          </span>
        </button>
      </div>
      {dialog}
    </article>
  );
}
