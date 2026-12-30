'use client';

import Link from 'next/link';
import { useId } from 'react';

import { alertStyles, buttonStyles } from '@/components/ui/controlStyles';
import { formatLeagueTime } from '@/lib/leagueTime';
import { cn } from '@/lib/utils';

import { Spinner } from '../ui/Spinner';
import { AvailabilityDropPicker } from './AvailabilityDropPicker';
import {
  usePlayerLeagueAvailability,
  type AvailabilityActionType,
  type AvailabilityStatus,
} from './usePlayerLeagueAvailability';

interface PlayerLeagueAvailabilityPanelProps {
  playerId: string;
}

function formatProcessingAt(value?: string, timeZone?: string): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;

  return formatLeagueTime(date, timeZone);
}

function getStatusClass(status: AvailabilityStatus): string {
  if (status === 'owned') return 'text-warning-text';
  if (status === 'your-roster') return 'text-primary';
  if (status === 'waiver') return 'text-foreground';
  if (status === 'closed') return 'text-muted-foreground';
  return 'text-success';
}

// A row action keeps a 44px tap target at the small size. Every row has one, so none is primary.
const ACTION_CLASS = cn(buttonStyles({ size: 'sm' }), 'min-h-11 min-w-16 shrink-0 px-3 text-xs');

function getStatusDotClass(status: AvailabilityStatus): string {
  if (status === 'owned') return 'bg-warning';
  if (status === 'your-roster') return 'bg-primary';
  if (status === 'waiver') return 'bg-foreground';
  if (status === 'closed') return 'bg-muted-foreground';
  return 'bg-success';
}

function getActionLabel(type: AvailabilityActionType, fallback: string): string {
  if (type === 'trade') return 'Trade';
  if (type === 'waiver') return 'Claim';
  if (type === 'add') return 'Add';
  return fallback;
}

export function PlayerLeagueAvailabilityPanel({
  playerId,
}: PlayerLeagueAvailabilityPanelProps): React.JSX.Element {
  const titleId = useId();
  const {
    authLoading,
    rows,
    loading,
    error,
    pendingActionLeagueId,
    actionMessage,
    dropChoice,
    setDropChoice,
    isSignedOut,
    summary,
    handleAddPlayer,
  } = usePlayerLeagueAvailability(playerId);

  return (
    <section
      aria-labelledby={titleId}
      className="flex min-h-0 flex-col overflow-hidden border border-border bg-card"
    >
      <div className="ground-ink shrink-0 border-b border-border px-4 py-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 id={titleId} className="heading-card">
              League availability
            </h2>
            <p className="mt-1 max-w-64 text-xs leading-5 text-muted-foreground">
              Roster status and next action by league.
            </p>
          </div>
          {loading || authLoading ? (
            <span className="shrink-0 border border-border px-2.5 py-1 text-xs font-medium">
              Checking
            </span>
          ) : summary.total > 0 ? (
            <div className="shrink-0 text-right">
              <div className="text-sm font-semibold tabular-nums">{summary.addable} available</div>
              <div className="mt-1 text-[0.6875rem] font-medium uppercase tracking-wide text-muted-foreground">
                {summary.waiver} waiver / {summary.owned} owned
                {summary.closed > 0 ? ` / ${summary.closed} closed` : ''}
              </div>
            </div>
          ) : (
            <span className="shrink-0 border border-border px-2.5 py-1 text-xs font-medium">
              No leagues
            </span>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex h-48 items-center justify-center">
          <Spinner label="Loading league availability" />
        </div>
      ) : error ? (
        <div role="alert" className={`m-5 p-4 text-sm ${alertStyles({ tone: 'error' })}`}>
          {error}
        </div>
      ) : rows.length === 0 ? (
        <div className="p-5 text-sm text-muted-foreground">
          {isSignedOut
            ? 'Sign in to see this player across your leagues.'
            : 'No league memberships found for your account.'}
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {actionMessage && (
            <div className="mx-4 mt-3 rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-foreground">
              {actionMessage}
            </div>
          )}
          <div className="divide-y divide-border">
            {rows.map((row) => {
              const processingAt = formatProcessingAt(row.waiver?.processingAt, row.timeZone);
              const detail = row.statusDetail
                ? row.statusDetail
                : row.owner
                  ? row.owner.isCurrentUser
                    ? row.owner.teamName
                    : `Owner: ${row.owner.teamName}`
                  : processingAt
                    ? `Processes ${processingAt}`
                    : row.status === 'waiver'
                      ? `${row.waiver?.pendingClaims ?? 0} pending claim${
                          row.waiver?.pendingClaims === 1 ? '' : 's'
                        }`
                      : 'Available now';

              return (
                <article
                  key={row.leagueId}
                  className="group px-4 py-3 transition-colors hover:bg-muted/20"
                >
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className={cn(
                          'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                          getStatusDotClass(row.status)
                        )}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="flex min-w-0 items-baseline gap-2">
                          <h3
                            className="truncate text-sm font-semibold leading-5 text-foreground"
                            title={row.leagueName}
                          >
                            {row.leagueName}
                          </h3>
                          <span
                            className={cn(
                              'shrink-0 text-[0.6875rem] font-semibold uppercase tracking-wide',
                              getStatusClass(row.status)
                            )}
                          >
                            {row.statusLabel}
                          </span>
                        </div>
                        <p
                          className="mt-0.5 truncate text-xs leading-4 text-muted-foreground"
                          title={row.teamName}
                        >
                          {row.teamName}
                        </p>
                        <p
                          className={cn(
                            'mt-1 text-xs leading-4 text-muted-foreground',
                            row.status !== 'closed' && 'truncate'
                          )}
                          title={detail}
                        >
                          {detail}
                        </p>
                      </div>
                    </div>

                    {row.action.type === 'add' ? (
                      <button
                        type="button"
                        onClick={() => void handleAddPlayer(row)}
                        disabled={pendingActionLeagueId === row.leagueId}
                        className={ACTION_CLASS}
                        aria-label={`${getActionLabel(row.action.type, row.action.label)} in ${row.leagueName}`}
                      >
                        {pendingActionLeagueId === row.leagueId
                          ? 'Adding'
                          : getActionLabel(row.action.type, row.action.label)}
                      </button>
                    ) : (
                      <Link
                        href={row.action.href}
                        className={ACTION_CLASS}
                        aria-label={`${getActionLabel(row.action.type, row.action.label)} in ${row.leagueName}`}
                      >
                        {getActionLabel(row.action.type, row.action.label)}
                      </Link>
                    )}
                  </div>
                  {dropChoice?.leagueId === row.leagueId && (
                    <AvailabilityDropPicker
                      row={row}
                      choice={dropChoice}
                      onChoiceChange={setDropChoice}
                      pendingLeagueId={pendingActionLeagueId}
                      onConfirm={(drop) => void handleAddPlayer(row, drop)}
                    />
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
