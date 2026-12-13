'use client';

import { EmptyState } from '@/components/ui/EmptyState';
import { buttonStyles, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import type {
  DraftHistoryDetail,
  DraftHistoryParticipant,
  DraftHistoryPick,
} from '@/server/draft/readModels/draftHistoryReadModel';

export function formatDraftHistoryDate(dateString: string | null) {
  if (!dateString) return 'Not recorded';

  return new Date(dateString).toLocaleDateString('en-AU', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getInitials(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export function DraftHistoryMetric({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="border border-border bg-background px-4 py-3">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

export function DraftHistoryPickFeature({
  label,
  pick,
}: {
  label: string;
  pick: DraftHistoryPick | null;
}) {
  if (!pick) {
    return (
      <section className="border border-border bg-card p-5">
        <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          {label}
        </p>
        <p className="mt-3 text-sm text-muted-foreground">No pick recorded</p>
      </section>
    );
  }

  return (
    <section className="border border-border bg-card p-5">
      <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-4 flex items-center gap-4">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md bg-primary text-lg font-semibold text-primary-foreground">
          {pick.overall}
        </div>
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold">{pick.player.name}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {pick.player.position} / {pick.player.club} / {pick.member.teamName}
          </p>
        </div>
      </div>
    </section>
  );
}

export function DraftHistoryRoundsView({
  draft,
  query,
  onClearSearch,
}: {
  draft: DraftHistoryDetail;
  query: string;
  onClearSearch: () => void;
}) {
  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const matchingRounds = draft.rounds
    .map((round) => {
      const picks = normalizedQuery
        ? round.picks.filter((pick) =>
            [
              pick.player.name,
              pick.player.position,
              pick.player.club,
              pick.member.teamName,
              pick.member.displayName,
              String(pick.overall),
              String(round.round),
            ]
              .join(' ')
              .toLowerCase()
              .includes(normalizedQuery)
          )
        : round.picks;

      return { round, picks };
    })
    .filter((entry) => entry.picks.length > 0);

  if (matchingRounds.length === 0) {
    return (
      <section className="border border-border bg-card">
        <EmptyState
          message={
            trimmedQuery
              ? `No picks match "${trimmedQuery}".`
              : 'No picks were recorded for this draft.'
          }
          action={
            trimmedQuery ? (
              <button
                type="button"
                onClick={onClearSearch}
                className={buttonStyles({ size: 'sm' })}
              >
                Clear search
              </button>
            ) : undefined
          }
        />
      </section>
    );
  }

  return (
    <section className="space-y-4">
      {matchingRounds.map(({ round, picks }) => (
        <article key={round.round} className="border border-border bg-card">
          <div className="border-b border-border px-5 py-4">
            <h2 className="text-lg font-semibold">Round {round.round}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {picks.length} of {round.picks.length} selections shown
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className={cn(tableStyles.table, 'min-w-[920px]')}>
              <thead>
                <tr className={tableStyles.headRow}>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-5')}>
                    Pick
                  </th>
                  <th
                    scope="col"
                    className={cn(tableStyles.th, 'sticky left-0 z-10 bg-muted px-5')}
                  >
                    Player
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Team
                  </th>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-5')}>
                    Slot
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Mode
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Time
                  </th>
                </tr>
              </thead>
              <tbody>
                {picks.map((pick) => (
                  <PickRow key={pick.id} pick={pick} />
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ))}
    </section>
  );
}

export function DraftHistoryRostersView({
  participants,
  query,
  onClearSearch,
}: {
  participants: DraftHistoryParticipant[];
  query: string;
  onClearSearch: () => void;
}) {
  const trimmedQuery = query.trim();
  const normalizedQuery = trimmedQuery.toLowerCase();

  const matchingParticipants = participants
    .map((participant) => {
      const picks = normalizedQuery
        ? participant.picks.filter((pick) =>
            [
              pick.player.name,
              pick.player.position,
              pick.player.club,
              participant.teamName,
              participant.displayName,
              String(pick.overall),
              String(pick.round),
            ]
              .join(' ')
              .toLowerCase()
              .includes(normalizedQuery)
          )
        : participant.picks;

      return { participant, picks };
    })
    .filter((entry) => (normalizedQuery ? entry.picks.length > 0 : true));

  if (matchingParticipants.length === 0) {
    return (
      <section className="border border-border bg-card">
        <EmptyState
          message={
            trimmedQuery
              ? `No rosters match "${trimmedQuery}".`
              : 'No rosters were recorded for this draft.'
          }
          action={
            trimmedQuery ? (
              <button
                type="button"
                onClick={onClearSearch}
                className={buttonStyles({ size: 'sm' })}
              >
                Clear search
              </button>
            ) : undefined
          }
        />
      </section>
    );
  }

  return (
    <section className="grid gap-4 xl:grid-cols-2">
      {matchingParticipants.map(({ participant, picks }) => (
        <article key={participant.id} className="border border-border bg-card">
          <div className="flex items-start justify-between gap-4 border-b border-border p-5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-semibold text-muted-foreground">
                {getInitials(participant.teamName)}
              </div>
              <div className="min-w-0">
                <h2 className="truncate text-lg font-semibold">{participant.teamName}</h2>
                <p className="truncate text-sm text-muted-foreground">
                  {participant.displayName} / Slot {participant.slot ?? '-'}
                </p>
              </div>
            </div>
            <span className="rounded-md bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
              {normalizedQuery
                ? `${picks.length} of ${participant.pickCount} picks`
                : `${participant.pickCount} picks`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className={cn(tableStyles.table, 'min-w-[640px]')}>
              <thead>
                <tr className={tableStyles.headRow}>
                  <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-5')}>
                    Pick
                  </th>
                  <th
                    scope="col"
                    className={cn(tableStyles.th, 'sticky left-0 z-10 bg-muted px-5')}
                  >
                    Player
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Position
                  </th>
                  <th scope="col" className={cn(tableStyles.th, 'px-5')}>
                    Club
                  </th>
                </tr>
              </thead>
              <tbody>
                {picks.map((pick) => (
                  <tr key={pick.id} className={tableStyles.row}>
                    <td className={cn(tableStyles.td, tableStyles.number, 'px-5 font-semibold')}>
                      #{pick.overall}
                    </td>
                    <td
                      className={cn(
                        tableStyles.td,
                        'sticky left-0 z-[1] bg-card px-5 shadow-[1px_0_0_0_var(--border)]'
                      )}
                    >
                      {pick.player.name}
                    </td>
                    <td className={cn(tableStyles.td, 'px-5 text-muted-foreground')}>
                      {pick.player.position}
                    </td>
                    <td className={cn(tableStyles.td, 'px-5 text-muted-foreground')}>
                      {pick.player.club}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      ))}
    </section>
  );
}

export function DraftHistoryTimelineView({
  picks,
  query,
  onClearSearch,
}: {
  picks: DraftHistoryPick[];
  query: string;
  onClearSearch: () => void;
}) {
  const trimmedQuery = query.trim();

  return (
    <section className="border border-border bg-card">
      <div className="border-b border-border px-5 py-4">
        <h2 className="text-lg font-semibold">Pick timeline</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Showing {picks.length} selections newest first
        </p>
      </div>
      {picks.length === 0 ? (
        <EmptyState
          message={
            trimmedQuery
              ? `No picks match "${trimmedQuery}".`
              : 'No picks were recorded for this draft.'
          }
          action={
            trimmedQuery ? (
              <button
                type="button"
                onClick={onClearSearch}
                className={buttonStyles({ size: 'sm' })}
              >
                Clear search
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="divide-y divide-border">
          {picks.map((pick) => (
            <div key={pick.id} className="grid gap-3 p-5 md:grid-cols-[96px_minmax(0,1fr)_220px]">
              <div className="text-sm font-semibold">#{pick.overall}</div>
              <div className="min-w-0">
                <p className="truncate font-semibold">{pick.player.name}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Round {pick.round} / {pick.player.position} / {pick.player.club}
                </p>
              </div>
              <div className="text-sm text-muted-foreground md:text-right">
                <p className="font-medium text-foreground">{pick.member.teamName}</p>
                <p>{formatDraftHistoryDate(pick.madeAt)}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function PickRow({ pick }: { pick: DraftHistoryPick }) {
  return (
    <tr className={tableStyles.row}>
      <td className={cn(tableStyles.td, tableStyles.number, 'px-5 font-semibold')}>
        #{pick.overall}
      </td>
      <td
        className={cn(
          tableStyles.td,
          'sticky left-0 z-[1] bg-card px-5 shadow-[1px_0_0_0_var(--border)]'
        )}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-muted text-xs font-semibold text-muted-foreground">
            {getInitials(pick.player.club)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold">{pick.player.name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {pick.player.position} / {pick.player.club}
            </p>
          </div>
        </div>
      </td>
      <td className={cn(tableStyles.td, 'px-5')}>{pick.member.teamName}</td>
      <td className={cn(tableStyles.td, tableStyles.number, 'px-5 text-muted-foreground')}>
        {pick.slot}
      </td>
      <td className={cn(tableStyles.td, 'px-5')}>
        <span className="rounded-md border border-border px-2 py-1 text-xs font-semibold text-muted-foreground">
          {pick.auto ? 'Auto' : 'Manual'}
        </span>
      </td>
      <td className={cn(tableStyles.td, 'px-5 text-muted-foreground')}>
        {formatDraftHistoryDate(pick.madeAt)}
      </td>
    </tr>
  );
}
