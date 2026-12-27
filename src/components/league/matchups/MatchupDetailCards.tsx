'use client';

import { ArrowDown } from 'lucide-react';

import {
  MatchupScoreLine,
  ResultChip,
  type CategoryResult,
} from '@/components/scores/MatchupScore';
import { tableStyles } from '@/components/ui/controlStyles';
import { playersLeftLine } from '@/lib/leagues/matchupPlayers';
import { cn } from '@/lib/utils';
import { formatCategoryValue } from '@/types/fantasyCategories';

import {
  formatFinalsBracketLabel,
  matchupResultLine,
  matchupStatusLabel,
  type MatchupCategoryRow,
  type MatchupModel,
  type MatchupPlayerContribution,
  type MatchupSide,
  type MatchupTeamSummary,
} from './matchupTypes';

export function MatchupHeadToHeadCard({
  leagueId,
  matchup,
  firstSide = 'home',
  timeZone,
}: {
  leagueId: string;
  matchup: MatchupModel;
  /** The team a phone shows on the left; a wider screen always starts with the home team. */
  firstSide?: MatchupSide;
  timeZone?: string;
}) {
  const squadHref = (member?: MatchupTeamSummary | null) =>
    member?.id
      ? `/leagues/${encodeURIComponent(leagueId)}/teams/${encodeURIComponent(member.id)}`
      : undefined;
  const home = {
    href: squadHref(matchup.homeMember),
    teamName: matchup.homeMember?.teamName ?? 'Home',
    logoUrl: matchup.homeMember?.teamLogoUrl ?? null,
    logoFraming: matchup.homeMember?.teamLogoFraming,
  };
  const away = {
    href: squadHref(matchup.awayMember),
    teamName: matchup.awayMember?.teamName ?? 'Away',
    logoUrl: matchup.awayMember?.teamLogoUrl ?? null,
    logoFraming: matchup.awayMember?.teamLogoFraming,
  };
  const homeWins = matchup.homeCategoryWins ?? 0;
  const awayWins = matchup.awayCategoryWins ?? 0;
  const homeFirst = (
    <MatchupScoreLine
      you={home}
      opponent={away}
      yourWins={homeWins}
      opponentWins={awayWins}
      resultLine={matchupResultLine(matchup)}
      stackOnPhones
    />
  );
  const playersLeft =
    matchup.status === 'LIVE'
      ? [matchup.homeMember, matchup.awayMember].flatMap((member) => {
          const left = playersLeftLine(member?.players ?? []);
          return left ? [`${member?.teamName}: ${left}`] : [];
        })
      : [];
  const finalsLabel =
    matchup.phase === 'FINALS' ? (formatFinalsBracketLabel(matchup.bracketKey) ?? 'Finals') : null;
  return (
    <div className="border-b border-border pb-4 max-md:border-b-0 max-md:pb-0">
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
      {firstSide === 'home' ? (
        homeFirst
      ) : (
        <>
          <div className="md:hidden">
            <MatchupScoreLine
              you={away}
              opponent={home}
              yourWins={awayWins}
              opponentWins={homeWins}
              resultLine={matchupResultLine(matchup)}
              stackOnPhones
            />
          </div>
          <div className="max-md:hidden">{homeFirst}</div>
        </>
      )}
      {playersLeft.length ? (
        <p className="mt-2 text-center text-xs text-muted-foreground">{playersLeft.join(' · ')}</p>
      ) : null}
    </div>
  );
}

export function CategoryTotalsGrid({ matchup }: { matchup: MatchupModel }) {
  const categoryRows = matchup.categoryRows ?? [];
  const hasStarted = matchup.status === 'LIVE' || matchup.status === 'FINAL';

  return (
    // A phone shows PhoneCategoryResults instead. A long table scrolls sideways on a tablet, so the region takes focus for keyboard scrolling.
    <div
      role="region"
      aria-label="Match-up totals by scoring category"
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A wide table needs a keyboard-scroll target.
      tabIndex={0}
      className={cn(
        tableStyles.frame,
        'relative overflow-x-auto max-md:hidden focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring'
      )}
    >
      {/* Auto layout sizes each category to its value, and Team stays pinned on sideways scroll,
          so the categories never shrink to nothing. */}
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

/** A player's number in a category; none when he has no stats or the provider left it out. */
export function playerStat(player: MatchupPlayerContribution, category: MatchupCategoryRow) {
  const entry = player.categories.find((row) => row.category === category.category);
  const value = entry?.value ?? null;
  const hasValue = value !== null && player.hasStats !== false;
  return { value, hasValue, rawValue: hasValue ? entry?.rawValue : undefined };
}

export function PlayerStatValue({
  player,
  category,
  changed = false,
  rawClassName = 'block text-[0.6875rem]',
}: {
  player: MatchupPlayerContribution;
  category: MatchupCategoryRow;
  /** The last refresh changed this number. */
  changed?: boolean;
  rawClassName?: string;
}) {
  const { value, hasValue, rawValue } = playerStat(player, category);
  const zeroed = player.noLosers?.status === 'COUNTED' && player.noLosers.multiplier === 0;
  return (
    <>
      {hasValue ? formatCategoryValue(value, category.category) : '–'}
      {changed ? <span className="sr-only"> (changed)</span> : null}
      {rawValue !== undefined ? (
        // BR-40: the raw line stays visible; a zeroed value is struck through, a halved one is
        // shown as "of" its raw value.
        <span className={cn('font-normal text-muted-foreground', rawClassName)}>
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
    </>
  );
}

export function PlayerCategoryCell({
  player,
  category,
  changed = false,
}: {
  player: MatchupPlayerContribution;
  category: MatchupCategoryRow;
  /** The last refresh changed this number. */
  changed?: boolean;
}) {
  return (
    <td
      className={cn(
        tableStyles.td,
        tableStyles.number,
        'px-1 py-2 last:pr-2',
        changed
          ? 'bg-accent font-bold text-accent-foreground'
          : playerStat(player, category).hasValue
            ? 'font-medium text-foreground'
            : 'text-muted-foreground'
      )}
    >
      <PlayerStatValue player={player} category={category} changed={changed} />
    </td>
  );
}
