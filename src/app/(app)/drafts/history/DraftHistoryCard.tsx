'use client';

import Link from 'next/link';
import { ArrowUpRight, CalendarClock, Trophy, Users } from 'lucide-react';

import { buttonStyles } from '@/components/ui/controlStyles';
import type { DraftHistorySummary } from '@/server/draft/readModels/draftHistoryReadModel';

function formatDate(dateString: string | null) {
  if (!dateString) return 'Not recorded';

  return new Date(dateString).toLocaleDateString('en-AU', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatStatus(status: string) {
  return status.toLowerCase().replace(/^\w/, (value) => value.toUpperCase());
}

function getStatusClasses(status: string) {
  if (status === 'COMPLETED') {
    return 'bg-success-soft text-success';
  }
  if (status === 'PAUSED') {
    return 'bg-warning-soft text-warning-text';
  }
  return 'bg-accent text-brand-bar';
}

function getInitials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function DraftHistorySummaryMetric({ label, value }: { label: string; value: number }) {
  return (
    <div className="border border-border bg-background px-4 py-3">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

export function DraftHistoryCard({ draft }: { draft: DraftHistorySummary }) {
  const leaders = [...draft.participants]
    .sort((a, b) => b.pickCount - a.pickCount || a.teamName.localeCompare(b.teamName))
    .slice(0, 4);

  return (
    <article className="overflow-hidden border border-border bg-card">
      <div className="grid gap-5 border-b border-border p-5 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${getStatusClasses(
                draft.status
              )}`}
            >
              {formatStatus(draft.status)}
            </span>
            <span className="rounded-md border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground">
              {draft.teamCount} teams
            </span>
            <span className="rounded-md border border-border px-2.5 py-1 text-xs font-semibold text-muted-foreground">
              {draft.picksMade}/{draft.totalPicks} picks
            </span>
          </div>
          <h2 className="mt-3 text-xl font-semibold tracking-tight">{draft.name}</h2>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="h-4 w-4" aria-hidden="true" />
              Completed {formatDate(draft.completedAt)}
            </span>
            <span>{draft.totalRounds} rounds</span>
            <span>{draft.completionPct}% complete</span>
            <span>{draft.selectedCategories.length} categories</span>
          </div>
        </div>
        <div className="grid gap-2 text-sm">
          <PickSummary label="First pick" pick={draft.firstPick} />
          <PickSummary label="Final pick" pick={draft.lastPick} />
        </div>
      </div>

      <div className="grid gap-5 p-5 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-end">
        <div>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            Roster snapshot
          </div>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {leaders.map((participant) => (
              <div key={participant.id} className="border-t border-border pt-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold text-muted-foreground">
                    {getInitials(participant.teamName)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{participant.teamName}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {participant.pickCount} picks
                    </p>
                  </div>
                </div>
                <div className="mt-3 flex flex-wrap gap-1">
                  {participant.positions.slice(0, 4).map((position) => (
                    <span
                      key={position.position}
                      className="rounded-md border border-border px-2 py-1 text-[0.6875rem] font-semibold text-muted-foreground"
                    >
                      {position.position} {position.count}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
        <Link
          href={`/drafts/history/${draft.id}?leagueId=${encodeURIComponent(draft.leagueId)}`}
          className={buttonStyles({ variant: 'primary' })}
        >
          Open full history
          <ArrowUpRight className="size-5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

function PickSummary({ label, pick }: { label: string; pick: DraftHistorySummary['firstPick'] }) {
  if (!pick) {
    return (
      <div className="border border-border bg-background p-3 text-muted-foreground">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em]">{label}</p>
        <p className="mt-1 text-sm font-medium">No pick recorded</p>
      </div>
    );
  }

  return (
    <div className="border border-border bg-background p-3">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-2 flex items-center gap-3">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
          <Trophy className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">
            #{pick.overall} {pick.player.name}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {pick.member.teamName} / {pick.player.position} / {pick.player.club}
          </p>
        </div>
      </div>
    </div>
  );
}
