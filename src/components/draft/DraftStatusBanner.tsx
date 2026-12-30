'use client';

import Link from 'next/link';
import { useState } from 'react';

import type { ReactNode } from 'react';

import { buttonStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { formatLeagueDayAndTime } from '@/lib/leagueTime';

interface DraftStatusBannerProps {
  status: string;
  onStartDraft?: () => void;
  isLoading?: boolean;
  /** When the draft starts on its own (null: it doesn't), and the zone to say it in. */
  startsAt?: string | null;
  timeZone?: string;
}

function howItStarts(startsAt: string | null | undefined, timeZone?: string, canStart = false) {
  if (startsAt === null) {
    return canStart ? 'It has no start time, so start it yourself.' : 'The commissioner starts it.';
  }
  if (startsAt && new Date(startsAt).getTime() <= Date.now()) {
    return canStart
      ? 'The start time has passed. Start it yourself or set a new time.'
      : 'The start time has passed. The commissioner can start it or set a new time.';
  }
  const time = startsAt
    ? `on ${formatLeagueDayAndTime(startsAt, timeZone)}`
    : 'at the scheduled time';
  return canStart
    ? `Start it yourself, or it starts ${time}.`
    : `The commissioner can start early, or it starts ${time}.`;
}

export default function DraftStatusBanner({
  status,
  onStartDraft,
  isLoading = false,
  startsAt,
  timeZone,
}: DraftStatusBannerProps) {
  const [localLoading, setLocalLoading] = useState(false);

  const handleStartDraft = async () => {
    if (!onStartDraft) return;

    setLocalLoading(true);
    try {
      await onStartDraft();
    } finally {
      setLocalLoading(false);
    }
  };

  const isActuallyLoading = isLoading || localLoading;
  const statusConfig: Record<
    string,
    {
      label: string;
      title: string;
      description: string;
      tone: string;
      icon: ReactNode;
    }
  > = {
    SCHEDULED: {
      label: 'Scheduled',
      title: 'Draft room is ready',
      description: `Participants can join now. ${howItStarts(startsAt, timeZone, Boolean(onStartDraft))} While you wait, queue players for auto-pick or star targets to your watchlist.`,
      tone: 'border-warning bg-warning text-warning-foreground',
      icon: (
        <svg
          aria-hidden="true"
          focusable="false"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      ),
    },
    LIVE: {
      label: 'Live',
      title: 'Draft is in progress',
      description: 'The clock is active and picks, queues, and auto-picks are live.',
      tone: 'border-success bg-success text-brand-bar-foreground',
      icon: (
        <svg
          aria-hidden="true"
          focusable="false"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M13 10V3L4 14h7v7l9-11h-7z"
          />
        </svg>
      ),
    },
    COMPLETED: {
      label: 'Completed',
      title: 'Draft is complete',
      description: 'All picks have been finalised and the room is now read-only.',
      tone: 'border-success bg-success text-brand-bar-foreground',
      icon: (
        <svg
          aria-hidden="true"
          focusable="false"
          className="h-5 w-5"
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      ),
    },
  };

  if (status === 'PAUSED') {
    return null;
  }

  const config = statusConfig[status] ?? {
    label: status,
    title: `Draft status: ${status}`,
    description: 'The draft room is active, but this state does not yet have dedicated messaging.',
    tone: 'border-border bg-muted text-foreground',
    icon: (
      <svg
        aria-hidden="true"
        focusable="false"
        className="h-5 w-5"
        fill="none"
        stroke="currentColor"
        viewBox="0 0 24 24"
      >
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
        />
      </svg>
    ),
  };

  return (
    <section className="w-full px-4 pt-4 max-md:pt-3 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 border border-border bg-card px-5 py-4 text-foreground max-md:gap-3 max-md:p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div
            className={`mt-0.5 max-md:hidden flex h-10 w-10 shrink-0 items-center justify-center border ${config.tone}`}
          >
            {config.icon}
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2 max-md:hidden">
              <span className="inline-flex items-center rounded-cut border border-border bg-muted px-2.5 py-1 text-[0.6875rem] font-semibold uppercase tracking-[0.24em] text-muted-foreground">
                {config.label}
              </span>
            </div>
            <div>
              <p className="text-sm font-semibold text-foreground">{config.title}</p>
              <p className="text-sm text-muted-foreground">{config.description}</p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/help#draft"
            className={`${textLinkStyles} text-sm max-md:inline-flex max-md:min-h-11 max-md:items-center`}
          >
            How the draft works
          </Link>
          {status === 'SCHEDULED' && onStartDraft ? (
            <button
              type="button"
              onClick={handleStartDraft}
              disabled={isActuallyLoading}
              className={buttonStyles({ variant: 'primary' })}
            >
              {isActuallyLoading ? 'Starting draft...' : 'Start draft now'}
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
