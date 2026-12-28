import { ResultChip, type CategoryResult } from '@/components/scores/MatchupScore';
import { tableStyles } from '@/components/ui/controlStyles';
import { categoryMargin, formatCategoryMargin } from '@/lib/leagues/matchupPlayers';
import { cn } from '@/lib/utils';
import { formatCategoryValue } from '@/types/fantasyCategories';

import { RatioVolumeSubline } from './MatchupDetailCards';
import type { MatchupCategoryRow, MatchupModel, MatchupSide } from './matchupTypes';

/**
 * The category result on a phone, one row per category: the first team's number, the category, the
 * other team's number. It runs to the edges of the card, so it needs no frame of its own.
 */
export function PhoneCategoryResults({
  matchup,
  firstSide,
}: {
  matchup: MatchupModel;
  firstSide: MatchupSide;
}) {
  const started = matchup.status === 'LIVE' || matchup.status === 'FINAL';
  const secondSide = firstSide === 'home' ? 'away' : 'home';
  const nameOf = (side: MatchupSide) =>
    side === 'home'
      ? (matchup.homeMember?.teamName ?? 'Home')
      : (matchup.awayMember?.teamName ?? 'Away');
  const cell = (row: MatchupCategoryRow, side: MatchupSide) => (
    <CategoryValueCell
      row={row}
      side={side}
      first={side === firstSide}
      started={started}
      bothForfeited={matchup.forfeit === 'both'}
    />
  );
  return (
    <div className="-mx-4 border-y border-border md:hidden">
      <table className={cn(tableStyles.table, 'table-fixed')}>
        <caption className="sr-only">Categories</caption>
        {/* The score above names both teams in the same order. */}
        <thead className="sr-only">
          <tr>
            <th scope="col">{nameOf(firstSide)}</th>
            <th scope="col">Category</th>
            <th scope="col">{nameOf(secondSide)}</th>
          </tr>
        </thead>
        <tbody>
          {(matchup.categoryRows ?? []).map((row) => (
            <tr key={row.category} className={cn(tableStyles.row, 'h-11')}>
              {cell(row, firstSide)}
              <th
                scope="row"
                className={cn(
                  tableStyles.td,
                  'px-1 py-1 text-center font-normal leading-tight text-foreground'
                )}
              >
                {row.label}
                {row.direction === 'LOW_WINS' ? (
                  <span className="block text-xs text-muted-foreground"> Lower wins</span>
                ) : null}
                {started && matchup.forfeit !== 'both' ? (
                  <span className="block text-xs font-medium tabular-nums text-muted-foreground">
                    {' '}
                    {formatCategoryMargin(categoryMargin(row, firstSide), row.category)}
                  </span>
                ) : null}
              </th>
              {cell(row, secondSide)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CategoryValueCell({
  row,
  side,
  first,
  started,
  bothForfeited,
}: {
  row: MatchupCategoryRow;
  side: MatchupSide;
  first: boolean;
  started: boolean;
  bothForfeited: boolean;
}) {
  const won = started && row.winner === side;
  const drawn = started && row.winner === 'draw' && !bothForfeited;
  const result: CategoryResult = won ? 'won' : drawn ? 'drawn' : 'lost';
  const value = side === 'home' ? row.homeValue : row.awayValue;
  const ratio = side === 'home' ? row.homeRatio : row.awayRatio;
  return (
    <td
      className={cn(
        tableStyles.td,
        'w-24 py-1 text-base tabular-nums',
        first ? 'pl-4 pr-2' : 'pl-2 pr-4',
        won
          ? 'bg-secondary font-bold text-foreground'
          : drawn || !started
            ? 'font-semibold text-foreground'
            : 'text-muted-foreground'
      )}
    >
      <span
        className={cn(
          'flex items-center justify-between gap-1',
          // The chip sits beside the category on both sides; the value is read first.
          first ? '' : 'flex-row-reverse'
        )}
      >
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
        <RatioVolumeSubline
          ratio={ratio}
          category={row.category}
          className={first ? 'text-left' : 'text-right'}
        />
      ) : null}
    </td>
  );
}
