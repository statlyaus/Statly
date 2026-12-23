'use client';

import { ArrowDown } from 'lucide-react';

import {
  MatchupScoreLine,
  ResultChip,
  type CategoryResult,
} from '@/components/scores/MatchupScore';
import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { formatCategoryValue } from '@/types/fantasyCategories';

import {
  formatFinalsBracketLabel,
  matchupResultLine,
  matchupStatusLabel,
  type MatchupCategoryRow,
  type MatchupModel,
  type MatchupPlayerContribution,
  type MatchupTeamSummary,
} from './matchupTypes';

const BOX_SCORE_SLOT_LABELS: Record<string, string> = {
  FWD: 'FWD',
  DEF: 'DEF',
  MID: 'MID',
  RUC: 'RUC',
  UTIL: 'UTIL',
  INTERCHANGE: 'INT',
  BENCH: 'BN',
};

export function MatchupHeadToHeadCard({
  matchup,
  timeZone,
}: {
  matchup: MatchupModel;
  timeZone?: string;
}) {
  const finalsLabel =
    matchup.phase === 'FINALS' ? (formatFinalsBracketLabel(matchup.bracketKey) ?? 'Finals') : null;
  return (
    <div className="border-b border-border pb-4">
      <p className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {finalsLabel ? (
          <span className="rounded bg-accent px-2 py-0.5 font-semibold text-foreground">
            {finalsLabel}
          </span>
        ) : null}
        {matchup.status === 'LIVE' ? (
          <span aria-hidden="true" className="size-2 rounded-full bg-status-live" />
        ) : null}
        <span
          className={matchup.status === 'LIVE' ? 'font-bold text-status-live' : 'font-semibold'}
        >
          {matchupStatusLabel(matchup, timeZone)}
        </span>
      </p>
      {matchup.waitingOnResults?.map((line) => (
        <p key={line} className="mb-2 text-xs text-muted-foreground">
          {line}
        </p>
      ))}
      <MatchupScoreLine
        you={{
          teamName: matchup.homeMember?.teamName ?? 'Home',
          logoUrl: matchup.homeMember?.teamLogoUrl ?? null,
          logoFraming: matchup.homeMember?.teamLogoFraming,
        }}
        opponent={{
          teamName: matchup.awayMember?.teamName ?? 'Away',
          logoUrl: matchup.awayMember?.teamLogoUrl ?? null,
          logoFraming: matchup.awayMember?.teamLogoFraming,
        }}
        yourWins={matchup.homeCategoryWins ?? 0}
        opponentWins={matchup.awayCategoryWins ?? 0}
        resultLine={matchupResultLine(matchup)}
      />
    </div>
  );
}

export function CategoryTotalsGrid({ matchup }: { matchup: MatchupModel }) {
  const categoryRows = matchup.categoryRows ?? [];
  const hasStarted = matchup.status === 'LIVE' || matchup.status === 'FINAL';

  return (
    // The table scrolls sideways on narrow screens, so the region takes focus for keyboard scrolling.
    <div
      role="region"
      aria-label="Match-up totals by scoring category"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A wide table needs a keyboard-scroll target.
      tabIndex={0}
      className={cn(
        tableStyles.frame,
        'relative overflow-x-auto focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-dashed focus-visible:outline-ring'
      )}
    >
      {/* Auto layout sizes each category to its value, and Team stays pinned on sideways scroll,
          so the categories never shrink to nothing on a phone. */}
      <table className={cn(tableStyles.table, 'min-w-full')}>
        <caption className="sr-only">Match-up totals by scoring category.</caption>
        <thead>
          <tr className={tableStyles.headRow}>
            <th
              scope="col"
              className={cn(tableStyles.th, 'sticky left-0 z-10 w-40 bg-muted px-3 py-2 sm:w-64')}
            >
              Team
            </th>
            {categoryRows.map((row) => (
              <th
                key={row.category}
                scope="col"
                className={cn(tableStyles.th, 'px-3 py-2 text-center')}
              >
                <abbr
                  title={row.direction === 'LOW_WINS' ? `${row.label} (lower wins)` : row.label}
                  className="no-underline"
                >
                  {row.shortLabel}
                </abbr>
                {row.direction === 'LOW_WINS' ? (
                  <span className="ml-0.5 inline-flex align-middle">
                    <ArrowDown aria-hidden="true" className="size-3" />
                    <span className="sr-only"> lower wins</span>
                  </span>
                ) : null}
              </th>
            ))}
            <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'w-20 px-3 py-2')}>
              Score
            </th>
          </tr>
        </thead>
        <tbody>
          <CategoryTotalsRow
            team={matchup.homeMember}
            side="home"
            categoryRows={categoryRows}
            score={matchup.homeCategoryWins ?? 0}
            started={hasStarted}
            bothForfeited={matchup.forfeit === 'both'}
          />
          <CategoryTotalsRow
            team={matchup.awayMember}
            side="away"
            categoryRows={categoryRows}
            score={matchup.awayCategoryWins ?? 0}
            started={hasStarted}
            bothForfeited={matchup.forfeit === 'both'}
          />
        </tbody>
      </table>
    </div>
  );
}

export function CategoryTotalsRow({
  team,
  side,
  categoryRows,
  score,
  started,
  bothForfeited = false,
}: {
  team?: MatchupTeamSummary | null;
  side: 'home' | 'away';
  categoryRows: MatchupCategoryRow[];
  score: number;
  started: boolean;
  /** Neither team had players, so each lost every category; no row has a winner. */
  bothForfeited?: boolean;
}) {
  return (
    <tr className={cn(tableStyles.row, 'bg-card')}>
      <th
        scope="row"
        className={cn(
          tableStyles.td,
          'sticky left-0 z-10 bg-card px-3 text-left font-semibold text-foreground shadow-[1px_0_0_0_var(--border)]'
        )}
      >
        {team?.teamName ?? (side === 'home' ? 'Home' : 'Away')}
      </th>
      {categoryRows.map((row) => {
        const isWinner = row.winner === side;
        const isDraw = row.winner === 'draw' && !bothForfeited;
        const result: CategoryResult = isWinner ? 'won' : isDraw ? 'drawn' : 'lost';
        return (
          <td
            key={row.category}
            className={cn(
              tableStyles.td,
              'px-3 text-center tabular-nums',
              isWinner
                ? 'bg-secondary font-semibold text-foreground'
                : isDraw
                  ? 'font-semibold text-foreground'
                  : 'text-muted-foreground'
            )}
          >
            <span className="inline-flex items-center justify-center gap-1.5">
              {formatCategoryValue(side === 'home' ? row.homeValue : row.awayValue, row.category)}
              {started ? (
                <ResultChip
                  result={result}
                  srLabel={`${row.label} ${result}`}
                  className="size-5 shrink-0"
                />
              ) : null}
            </span>
          </td>
        );
      })}
      <td
        className={cn(
          tableStyles.td,
          tableStyles.number,
          'border-l border-border px-3 font-sans text-xl font-bold text-foreground'
        )}
      >
        {score}
      </td>
    </tr>
  );
}

export function BoxScoreSlot({ slot }: { slot: string }) {
  const label = BOX_SCORE_SLOT_LABELS[slot] ?? slot;
  const isInterchange = slot === 'INTERCHANGE';
  return (
    <span
      className={`inline-flex h-6 w-11 items-center justify-center rounded-sm text-[0.6875rem] font-bold ${
        isInterchange ? 'border border-border text-foreground' : 'bg-foreground text-background'
      }`}
    >
      {label}
    </span>
  );
}

export function PlayerCategoryCell({
  player,
  category,
}: {
  player?: MatchupPlayerContribution;
  category: MatchupCategoryRow;
}) {
  const entry = player?.categories.find((row) => row.category === category.category);
  const value = entry?.value;
  const hasValue = value !== undefined && value !== null && player?.hasStats !== false;
  const rawValue = hasValue ? entry?.rawValue : undefined;
  const zeroed = player?.noLosers?.status === 'COUNTED' && player.noLosers.multiplier === 0;

  return (
    <td
      className={cn(
        tableStyles.td,
        tableStyles.number,
        'px-2 py-2',
        hasValue ? 'font-medium text-foreground' : 'text-muted-foreground'
      )}
    >
      {hasValue ? formatCategoryValue(value, category.category) : '–'}
      {rawValue !== undefined ? (
        // BR-40: the raw line stays visible; a zeroed value is struck through, a halved one is
        // shown as "of" its raw value.
        <span className="block text-[0.6875rem] font-normal text-muted-foreground">
          <span aria-hidden="true">
            {zeroed ? (
              <s>{formatCategoryValue(rawValue, category.category)}</s>
            ) : (
              `of ${formatCategoryValue(rawValue, category.category)}`
            )}
          </span>
          <span className="sr-only">
            {zeroed
              ? `, raw ${formatCategoryValue(rawValue, category.category)} not counted`
              : ` counted of raw ${formatCategoryValue(rawValue, category.category)}`}
          </span>
        </span>
      ) : null}
    </td>
  );
}
