'use client';

import { ArrowDown } from 'lucide-react';

import {
  MatchupScoreLine,
  ResultChip,
  type CategoryResult,
} from '@/components/scores/MatchupScore';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { alertStyles, badgeStyles, tableStyles } from '@/components/ui/controlStyles';
import {
  categoryMargin,
  closestCategories,
  formatCategoryMargin,
  formatManGamesLine,
  summarizeManGames,
  type ActiveSlotCounts,
} from '@/lib/leagues/matchupPlayers';
import { cn } from '@/lib/utils';
import { formatCategoryValue } from '@/types/fantasyCategories';

import {
  formatFinalsBracketLabel,
  matchupResultLine,
  matchupStatusLabel,
  type MatchupCategoryRatio,
  type MatchupCategoryRow,
  type MatchupModel,
  type MatchupPlayerContribution,
  type MatchupSide,
  type MatchupTeamSummary,
} from './matchupTypes';

export function RatioVolumeSubline({
  ratio,
  category,
  className,
}: {
  ratio?: MatchupCategoryRatio;
  category: string;
  className?: string;
}) {
  if (!ratio || ratio.denominator <= 0) return null;
  const num = ratio.numerator.toLocaleString('en-AU');
  const den = ratio.denominator.toLocaleString('en-AU');
  const srText =
    category === 'disposalEffPct' ? `, ${num} effective of ${den} disposals` : `, ${num} of ${den}`;
  return (
    <span className={cn('block text-xs font-normal tabular-nums text-muted-foreground', className)}>
      <span aria-hidden="true">{`${num}/${den}`}</span>
      <span className="sr-only">{srText}</span>
    </span>
  );
}

export function ClosestCategoriesStrip({
  matchup,
  firstSide = 'home',
}: {
  matchup: MatchupModel;
  firstSide?: MatchupSide;
}) {
  if (matchup.status !== 'LIVE' || matchup.forfeit) return null;
  const closest = closestCategories(matchup.categoryRows ?? [], firstSide, 3);
  if (closest.length === 0) return null;

  return (
    <div
      role="region"
      aria-label="Closest categories"
      className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-y border-border bg-muted/40 px-3 py-2 text-xs text-foreground"
    >
      <span className="font-semibold text-muted-foreground">Closest categories</span>
      <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {closest.map((item) => (
          <li key={item.category} className="inline-flex items-center gap-1.5">
            <ResultChip
              result={item.result}
              srLabel={`${item.label} ${item.result}`}
              className="size-5 shrink-0"
            />
            <abbr title={item.label} className="font-semibold text-foreground no-underline">
              {item.shortLabel}
            </abbr>
            <span className="tabular-nums text-muted-foreground">{item.formattedMargin}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function MatchupHeadToHeadCard({
  leagueId,
  matchup,
  firstSide = 'home',
  lineupSlots,
  timeZone,
}: {
  leagueId: string;
  matchup: MatchupModel;
  /** The team a phone shows on the left; a wider screen always starts with the home team. */
  firstSide?: MatchupSide;
  lineupSlots?: ActiveSlotCounts | null;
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
  const manGamesEntries = [matchup.homeMember, matchup.awayMember].flatMap((member) => {
    const summary = summarizeManGames(member?.players ?? [], lineupSlots);
    const line = formatManGamesLine(summary, matchup.status);
    return line ? [{ text: `${member?.teamName}: ${line}`, shortHanded: summary.shortHanded }] : [];
  });
  const warnShortHanded =
    matchup.status === 'SCHEDULED' && manGamesEntries.some((entry) => entry.shortHanded);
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
      {manGamesEntries.length ? (
        <p
          className={cn(
            'mt-2 text-center text-xs',
            warnShortHanded ? 'font-semibold text-warning-text' : 'text-muted-foreground'
          )}
        >
          {manGamesEntries.map((entry) => entry.text).join(' · ')}
        </p>
      ) : null}
    </div>
  );
}

export function CategoryTotalsGrid({
  matchup,
  firstSide = 'home',
  isViewer = false,
}: {
  matchup: MatchupModel;
  firstSide?: MatchupSide;
  isViewer?: boolean;
}) {
  const categoryRows = matchup.categoryRows ?? [];
  const hasStarted = matchup.status === 'LIVE' || matchup.status === 'FINAL';
  const showMarginRow = hasStarted && matchup.forfeit !== 'both' && categoryRows.length > 0;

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
        {showMarginRow ? (
          <tfoot>
            <tr className={cn(tableStyles.row, 'border-t border-border bg-muted/50 text-xs')}>
              <th
                scope="row"
                className={cn(
                  tableStyles.td,
                  'sticky left-0 z-10 bg-muted px-3 py-2 text-left font-semibold text-muted-foreground shadow-[1px_0_0_0_var(--border)]'
                )}
              >
                {isViewer ? 'Your margin' : 'Margin'}
              </th>
              {categoryRows.map((row) => (
                <td
                  key={row.category}
                  className={cn(
                    tableStyles.td,
                    'px-3 py-2 text-center font-medium tabular-nums text-muted-foreground'
                  )}
                >
                  {formatCategoryMargin(categoryMargin(row, firstSide), row.category)}
                </td>
              ))}
              <td className={cn(tableStyles.td, 'border-l border-border px-3 py-2')} />
            </tr>
          </tfoot>
        ) : null}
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
        const value = side === 'home' ? row.homeValue : row.awayValue;
        const ratio = side === 'home' ? row.homeRatio : row.awayRatio;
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
              {formatCategoryValue(value, row.category)}
              {started ? (
                <ResultChip
                  result={result}
                  srLabel={`${row.label} ${result}`}
                  className="size-5 shrink-0"
                />
              ) : null}
            </span>
            {started && value !== null ? (
              <RatioVolumeSubline ratio={ratio} category={row.category} />
            ) : null}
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

export function ProvisionalProjectionDisclosure({ matchup }: { matchup: MatchupModel }) {
  const projection = matchup.provisionalProjection;
  if (matchup.status !== 'LIVE' || !projection || matchup.forfeit) return null;

  const rows = projection.categoryRows;
  const renderRow = (
    team: MatchupTeamSummary | null | undefined,
    side: 'home' | 'away',
    score: number
  ) => (
    <tr className={tableStyles.row}>
      <th
        scope="row"
        className={cn(
          tableStyles.compactTd,
          'sticky left-0 z-10 bg-card pr-3 text-left font-semibold text-foreground shadow-[1px_0_0_0_var(--border)]'
        )}
      >
        {team?.teamName ?? (side === 'home' ? 'Home' : 'Away')}
      </th>
      {rows.map((row) => {
        const result: CategoryResult =
          row.winner === side ? 'won' : row.winner === 'draw' ? 'drawn' : 'lost';
        const value = side === 'home' ? row.homeValue : row.awayValue;
        return (
          <td
            key={row.category}
            className={cn(
              tableStyles.compactTd,
              'px-2.5 text-center tabular-nums',
              result === 'won'
                ? 'bg-secondary font-semibold text-foreground'
                : result === 'drawn'
                  ? 'font-semibold text-foreground'
                  : 'text-muted-foreground'
            )}
          >
            <span className="inline-flex items-center justify-center gap-1.5">
              {formatCategoryValue(value, row.category)}
              <ResultChip
                result={result}
                srLabel={`Projected ${row.label} ${result}`}
                className="size-5 shrink-0"
              />
            </span>
          </td>
        );
      })}
      <td
        className={cn(
          tableStyles.compactTd,
          tableStyles.number,
          'border-l border-border pl-3 font-sans text-base font-bold text-foreground'
        )}
      >
        {score}
      </td>
    </tr>
  );

  return (
    <details className="border-t border-border pt-2">
      <summary className={cn(disclosureSummary, 'text-sm font-semibold text-foreground')}>
        Show provisional projected finish
      </summary>
      <div className="mt-2 space-y-2">
        <div
          className={cn(
            alertStyles({ tone: 'info' }),
            'flex flex-wrap items-center gap-2 px-3 py-2 text-xs'
          )}
        >
          <span className={badgeStyles({ tone: 'brand', size: 'xs' })}>Provisional</span>
          <span>
            Actual totals plus remaining starters&apos; prior-season per-game averages. Replaces as
            games finish.
          </span>
        </div>
        <div
          role="region"
          aria-label="Provisional projected finish by scoring category"
          // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Wide table needs keyboard scroll.
          tabIndex={0}
          className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-ring"
        >
          <table className={cn(tableStyles.compactTable, 'min-w-full text-sm')}>
            <caption className="sr-only">Provisional projected finish by scoring category.</caption>
            <thead>
              <tr className={tableStyles.headRow}>
                <th
                  scope="col"
                  className={cn(
                    tableStyles.compactTh,
                    'sticky left-0 z-10 bg-muted pr-3 text-left'
                  )}
                >
                  Team
                </th>
                {rows.map((row) => (
                  <th
                    key={row.category}
                    scope="col"
                    className={cn(tableStyles.compactTh, 'px-2.5 text-center')}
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
                <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number, 'pl-3')}>
                  Score
                </th>
              </tr>
            </thead>
            <tbody>
              {renderRow(matchup.homeMember, 'home', projection.homeCategoryWins)}
              {renderRow(matchup.awayMember, 'away', projection.awayCategoryWins)}
            </tbody>
          </table>
        </div>
      </div>
    </details>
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
