'use client';

import { useId, useMemo, useState } from 'react';
import Link from 'next/link';

import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import {
  draftHubHeroShellClass,
  draftHubSkyPillClass,
  draftHubSkyPillSmClass,
  draftHubSlatePillSmClass,
} from '@/components/draft/draftHubChrome';
import type { DraftClubListItem } from '@/lib/draftTrades/contracts';
import { chipStyles, focusInset, tableStyles, textLinkStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

type ViewMode = 'cards' | 'table';

type TableSortKey = 'club' | 'trades' | 'assets';

type TableSort = { key: TableSortKey; dir: 'asc' | 'desc' };

function sortClubs(list: DraftClubListItem[], sort: TableSort): DraftClubListItem[] {
  const copy = [...list];
  const mult = sort.dir === 'asc' ? 1 : -1;
  copy.sort((a, b) => {
    if (sort.key === 'club') {
      return mult * a.clubName.localeCompare(b.clubName);
    }
    if (sort.key === 'trades') {
      const d = a.tradeCount - b.tradeCount;
      if (d !== 0) return mult * d;
      return a.clubName.localeCompare(b.clubName);
    }
    const d = a.assetCount - b.assetCount;
    if (d !== 0) return mult * d;
    return a.clubName.localeCompare(b.clubName);
  });
  return copy;
}

function sortSummaryLine(sort: TableSort): string {
  if (sort.key === 'club') {
    return sort.dir === 'asc' ? 'Sorted A–Z by club name.' : 'Sorted Z–A by club name.';
  }
  if (sort.key === 'trades') {
    return sort.dir === 'desc'
      ? 'Sorted by trades (most first).'
      : 'Sorted by trades (fewest first).';
  }
  return sort.dir === 'desc'
    ? 'Sorted by assets (most first).'
    : 'Sorted by assets (fewest first).';
}

function yearRangeLabel(club: DraftClubListItem): string {
  if (club.firstYear && club.lastYear) {
    return `${club.firstYear}–${club.lastYear}`;
  }
  return 'Years unknown';
}

function clubLinkLabel(club: DraftClubListItem): string {
  const years = yearRangeLabel(club);
  return `${club.clubName}, ${club.tradeCount} trades, ${years}. View trade history.`;
}

// The sort buttons fill their header cells in the table's scroll frame, so the ring sits inside.
const sortThBtnClass = `inline-flex min-h-10 w-full items-center justify-end gap-1 rounded-cut px-4 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-muted/80 hover:text-foreground sm:min-h-0 ${focusInset}`;

export function DraftClubsDirectory({ clubs }: { clubs: DraftClubListItem[] }) {
  const [view, setView] = useState<ViewMode>('table');
  const [tableSort, setTableSort] = useState<TableSort>({ key: 'club', dir: 'asc' });
  const cardsPanelId = useId();
  const tablePanelId = useId();

  const sortedClubs = useMemo(() => sortClubs(clubs, tableSort), [clubs, tableSort]);

  function toggleClubSort() {
    setTableSort((s) =>
      s.key === 'club'
        ? { key: 'club', dir: s.dir === 'asc' ? 'desc' : 'asc' }
        : { key: 'club', dir: 'asc' }
    );
  }

  function toggleTradesSort() {
    setTableSort((s) =>
      s.key === 'trades'
        ? { key: 'trades', dir: s.dir === 'desc' ? 'asc' : 'desc' }
        : { key: 'trades', dir: 'desc' }
    );
  }

  function toggleAssetsSort() {
    setTableSort((s) =>
      s.key === 'assets'
        ? { key: 'assets', dir: s.dir === 'desc' ? 'asc' : 'desc' }
        : { key: 'assets', dir: 'desc' }
    );
  }

  return (
    <section className="space-y-6" aria-labelledby="club-directory-heading">
      <header className={draftHubHeroShellClass}>
        <div className="flex flex-col gap-5 border-b border-brand-bar/20 pb-5 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 max-w-3xl">
            <p className="text-xs font-semibold text-brand-bar">Club lens</p>
            <h2
              id="club-directory-heading"
              className="mt-2 text-2xl font-semibold tracking-tight text-foreground md:text-3xl"
            >
              Club trade directory
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground md:text-base">
              Browse every AFL club and open its full draft trade history, using the same data model
              as the season explorer.
            </p>
            <p className="mt-2 text-xs text-muted-foreground">{sortSummaryLine(tableSort)}</p>
          </div>
          <div
            className="grid shrink-0 grid-cols-2 gap-2"
            role="group"
            aria-label="Choose directory layout"
          >
            <button
              type="button"
              className={chipStyles({
                picked: view === 'cards',
                className: 'justify-center',
              })}
              aria-pressed={view === 'cards'}
              onClick={() => setView('cards')}
            >
              Cards
            </button>
            <button
              type="button"
              className={chipStyles({
                picked: view === 'table',
                className: 'justify-center',
              })}
              aria-pressed={view === 'table'}
              onClick={() => setView('table')}
            >
              Table
            </button>
          </div>
        </div>
      </header>

      {view === 'cards' ? (
        <div id={cardsPanelId} className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {sortedClubs.map((club) => (
            // The whole card is one link: the name's link stretches over it, so the pills and the
            // tiles open the club too, and the card draws the ring.
            <article
              key={club.clubSlug}
              className="relative border border-border bg-card p-4 transition hover:bg-muted has-[a:focus-visible]:outline-[3px] has-[a:focus-visible]:outline-dashed has-[a:focus-visible]:outline-ring has-[a:focus-visible]:outline-offset-[-3px]"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <Link
                  href={`/draft/clubs/${club.clubSlug}`}
                  className="group flex min-w-0 items-center gap-2 text-base font-semibold text-foreground after:absolute after:inset-0 focus-visible:outline-none"
                  aria-label={clubLinkLabel(club)}
                >
                  <DraftTeamLogo team={club.clubName} size={20} withCircle />
                  <span className="break-words group-hover:text-primary">{club.clubName}</span>
                </Link>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  <span className={`${draftHubSkyPillClass} tabular-nums`}>
                    {club.tradeCount} trades
                  </span>
                  {club.firstYear && club.lastYear ? (
                    <span className={`${draftHubSkyPillClass} tabular-nums`}>
                      {club.firstYear}–{club.lastYear}
                    </span>
                  ) : (
                    <span className="inline-flex items-center border border-border bg-muted px-3 py-1 text-sm font-medium text-muted-foreground">
                      Years TBC
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="border border-border bg-background p-3 text-center">
                  <p className="text-xs font-semibold text-muted-foreground">Assets</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums tracking-tight text-foreground">
                    {club.assetCount}
                  </p>
                </div>
                <div className="border border-border bg-background p-3 text-center">
                  <p className="text-xs font-semibold text-muted-foreground">Club sides</p>
                  <p className="mt-1 text-lg font-semibold tabular-nums tracking-tight text-foreground">
                    {club.partyCount}
                  </p>
                  <p className="mt-0.5 text-xs leading-tight text-muted-foreground">
                    Rows as a party
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div
          id={tablePanelId}
          className={tableStyles.frame}
          role="region"
          aria-label="Club directory as a table"
        >
          <table className={cn(tableStyles.table, 'table-fixed')}>
            <caption className="sr-only">
              AFL clubs with draft trade counts and year coverage. {sortSummaryLine(tableSort)} Use
              the column headers to change sort.
            </caption>
            <colgroup>
              <col className="min-w-48" />
              <col className="w-24" />
              <col className="w-28" />
              <col className="w-36" />
            </colgroup>
            <thead>
              <tr className={tableStyles.headRow}>
                {/* Club stays pinned on sideways scroll so each row keeps its name on a phone. */}
                <th
                  scope="col"
                  className={cn(tableStyles.th, 'sticky left-0 z-20 bg-muted p-0')}
                  aria-sort={
                    tableSort.key === 'club'
                      ? tableSort.dir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className={cn(sortThBtnClass, 'justify-start')}
                    onClick={toggleClubSort}
                    aria-label={
                      tableSort.key === 'club'
                        ? `Club column, sorted ${tableSort.dir === 'asc' ? 'A to Z' : 'Z to A'}. Select to reverse.`
                        : 'Sort by club name, A to Z'
                    }
                  >
                    Club
                    {tableSort.key === 'club' ? (
                      <span className="text-muted-foreground" aria-hidden="true">
                        {tableSort.dir === 'asc' ? '↑' : '↓'}
                      </span>
                    ) : null}
                  </button>
                </th>
                <th
                  scope="col"
                  className={cn(tableStyles.th, tableStyles.number, 'p-0')}
                  aria-sort={
                    tableSort.key === 'trades'
                      ? tableSort.dir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className={sortThBtnClass}
                    onClick={toggleTradesSort}
                    aria-label={
                      tableSort.key === 'trades'
                        ? `Trades column, sorted ${tableSort.dir === 'desc' ? 'high to low' : 'low to high'}. Select to reverse.`
                        : 'Sort by trades, highest first'
                    }
                  >
                    Trades
                    {tableSort.key === 'trades' ? (
                      <span className="text-foreground" aria-hidden="true">
                        {tableSort.dir === 'desc' ? '↓' : '↑'}
                      </span>
                    ) : null}
                  </button>
                </th>
                <th
                  scope="col"
                  className={cn(tableStyles.th, tableStyles.number, 'p-0')}
                  aria-sort={
                    tableSort.key === 'assets'
                      ? tableSort.dir === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  <button
                    type="button"
                    className={sortThBtnClass}
                    onClick={toggleAssetsSort}
                    aria-label={
                      tableSort.key === 'assets'
                        ? `Assets column, sorted ${tableSort.dir === 'desc' ? 'high to low' : 'low to high'}. Select to reverse.`
                        : 'Sort by assets, highest first'
                    }
                  >
                    Assets
                    {tableSort.key === 'assets' ? (
                      <span className="text-foreground" aria-hidden="true">
                        {tableSort.dir === 'desc' ? '↓' : '↑'}
                      </span>
                    ) : null}
                  </button>
                </th>
                <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                  Years
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedClubs.map((club) => (
                <tr key={club.clubSlug} className={cn(tableStyles.linkRow, 'group')}>
                  <td
                    className={cn(
                      tableStyles.td,
                      'sticky left-0 z-[1] min-w-0 bg-card shadow-[1px_0_0_0_var(--border)] transition-colors group-hover:bg-[color-mix(in_srgb,var(--muted)_50%,var(--card))]'
                    )}
                  >
                    <div className="flex items-center gap-2">
                      <DraftTeamLogo team={club.clubName} size={16} withCircle />
                      <Link
                        href={`/draft/clubs/${club.clubSlug}`}
                        className={cn(textLinkStyles, 'font-medium')}
                        aria-label={clubLinkLabel(club)}
                      >
                        {club.clubName}
                      </Link>
                    </div>
                  </td>
                  <td className={cn(tableStyles.td, tableStyles.number)}>
                    <div className="flex justify-end">
                      <span className={draftHubSkyPillSmClass}>{club.tradeCount}</span>
                    </div>
                  </td>
                  <td className={cn(tableStyles.td, tableStyles.number)}>
                    <div className="flex justify-end">
                      <span className={draftHubSlatePillSmClass}>{club.assetCount}</span>
                    </div>
                  </td>
                  <td className={cn(tableStyles.td, tableStyles.number)}>
                    <div className="flex justify-end">
                      {club.firstYear && club.lastYear ? (
                        <span className={draftHubSkyPillSmClass}>
                          {club.firstYear}–{club.lastYear}
                        </span>
                      ) : (
                        <span className={draftHubSlatePillSmClass}>—</span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
