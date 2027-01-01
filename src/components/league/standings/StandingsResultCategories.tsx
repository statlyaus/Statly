import { ArrowDown } from 'lucide-react';
import type { CSSProperties } from 'react';

import type {
  MatchupCategoryRow,
  MatchupModel,
  MatchupSide,
} from '@/components/league/matchups/matchupTypes';
import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import { formatCategoryValue } from '@/types/fantasyCategories';

import type { RoundFixture } from './roundFixtures';

interface Side {
  side: MatchupSide;
  teamName: string;
  categoriesWon: number;
}

/** Every category of one matchup and who won it: a row per team, or a row per category on a phone. */
export function StandingsResultCategories({
  fixture: { team, opponent, game },
  matchup,
}: {
  fixture: RoundFixture;
  matchup: MatchupModel;
}): React.JSX.Element {
  const isHome = matchup.homeMember?.id === team.memberId;
  const first: Side = {
    side: isHome ? 'home' : 'away',
    teamName: team.teamName,
    categoriesWon: game.categoriesFor,
  };
  const second: Side = {
    side: isHome ? 'away' : 'home',
    teamName: opponent.teamName,
    categoriesWon: game.categoriesAgainst,
  };
  const rows = matchup.categoryRows ?? [];
  const bothForfeited = matchup.forfeit === 'both';
  const caption = `Categories, ${first.teamName} v ${second.teamName}`;

  return (
    <>
      <div
        role="region"
        aria-label={caption}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- A wide table needs a keyboard-scroll target.
        tabIndex={0}
        className="relative overflow-x-auto px-6 pb-6 pt-2 max-md:hidden focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring focus-visible:-outline-offset-2"
      >
        <table
          className={cn(
            tableStyles.table,
            'min-w-[var(--categories-min)] table-fixed text-base tabular-nums'
          )}
          style={{ '--categories-min': `${14 + rows.length * 3}rem` } as CSSProperties}
        >
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="h-11 border-b border-border">
              <th scope="col" className={cn(tableStyles.th, 'w-40 p-0 align-middle xl:w-60')}>
                <span className="sr-only">Team</span>
              </th>
              {rows.map((row) => (
                <th
                  key={row.category}
                  scope="col"
                  className={cn(
                    tableStyles.th,
                    'px-2 py-0 text-center align-middle text-[0.8125rem]'
                  )}
                >
                  <abbr title={row.label} className="no-underline">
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
              <th scope="col" className={cn(tableStyles.th, 'w-16 p-0 xl:w-20')}>
                <span className="sr-only">Categories won</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {[first, second].map(({ side, teamName, categoriesWon }) => (
              <tr key={side} className={cn(tableStyles.row, 'h-12')}>
                <th
                  scope="row"
                  className={cn(
                    tableStyles.td,
                    'py-1 pl-0 pr-4 text-left text-[0.9375rem] font-semibold text-foreground wrap-anywhere'
                  )}
                >
                  {teamName}
                </th>
                {rows.map((row) => (
                  <ValueCell
                    key={row.category}
                    row={row}
                    side={side}
                    bothForfeited={bothForfeited}
                    className="px-2"
                  />
                ))}
                <td
                  className={cn(
                    tableStyles.td,
                    'px-2 py-0 text-center font-display text-xl font-extrabold text-foreground'
                  )}
                >
                  {categoriesWon}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-3 pb-4 md:hidden">
        <table className={cn(tableStyles.table, 'table-fixed border-t border-border')}>
          <caption className="sr-only">{caption}</caption>
          <colgroup>
            <col className="w-20" />
            <col />
            <col className="w-20" />
          </colgroup>
          <thead className="sr-only">
            <tr>
              <th scope="col">{first.teamName}</th>
              <th scope="col">Category</th>
              <th scope="col">{second.teamName}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.category} className={cn(tableStyles.row, 'h-12')}>
                <ValueCell
                  row={row}
                  side={first.side}
                  bothForfeited={bothForfeited}
                  className="px-1 text-base"
                />
                <th
                  scope="row"
                  className={cn(
                    tableStyles.td,
                    'px-1 py-1 text-center font-medium leading-tight text-foreground'
                  )}
                >
                  {row.label}
                  {row.direction === 'LOW_WINS' ? (
                    <span className="block text-xs font-normal text-muted-foreground">
                      {' '}
                      Lower wins
                    </span>
                  ) : null}
                </th>
                <ValueCell
                  row={row}
                  side={second.side}
                  bothForfeited={bothForfeited}
                  className="px-1 text-base"
                />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function ValueCell({
  row,
  side,
  bothForfeited,
  className,
}: {
  row: MatchupCategoryRow;
  side: MatchupSide;
  /** Neither team could play, so each lost every category and nothing was drawn. */
  bothForfeited: boolean;
  className: string;
}) {
  const isWinner = row.winner === side;
  const isDrawn = row.winner === 'draw' && !bothForfeited;
  return (
    <td
      className={cn(
        tableStyles.td,
        'py-0 text-center tabular-nums',
        className,
        isWinner
          ? 'bg-secondary font-extrabold text-foreground'
          : isDrawn
            ? 'font-semibold text-foreground'
            : 'text-muted-foreground'
      )}
    >
      {formatCategoryValue(side === 'home' ? row.homeValue : row.awayValue, row.category)}
      {isWinner || isDrawn ? (
        <span className="sr-only"> ({isWinner ? 'won' : 'drawn'})</span>
      ) : null}
    </td>
  );
}
