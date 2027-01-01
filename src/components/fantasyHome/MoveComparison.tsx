import { ULTIMATE_FOOTY_TEAM_PRICE } from '@/components/fantasyHome/MoveScoreboard';
import { tableStyles } from '@/components/ui/controlStyles';
import { MAX_KEEPER_COUNT } from '@/lib/keeperRules';
import { cn } from '@/lib/utils';
import { LEAGUE_CONSTRAINTS } from '@/types/leagues';
import {
  FANTASY_CATEGORIES,
  isSelectableFantasyCategory,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

const categoryCount = (Object.keys(FANTASY_CATEGORIES) as FantasyCategoryKey[]).filter(
  isSelectableFantasyCategory
).length;
const { min: minCategories, max: maxCategories } = LEAGUE_CONSTRAINTS.categories;

/** The Ultimate Footy column is the feature list on its own site, dated under the table. */
const ROWS = [
  ['Price', `$${ULTIMATE_FOOTY_TEAM_PRICE} a team`, 'Free'],
  ['Finals settings', '$99.95 upgrade', 'Top 4, 6 or 8'],
  ['Custom fixture', '$99.95 upgrade', 'Yes'],
  [
    'Scoring',
    'Categories',
    `${minCategories} to ${maxCategories} categories from ${categoryCount}`,
  ],
  ['Drafts', 'Live, slow, autopick or offline', 'Live or slow'],
  ['Keepers', 'Yes', `Up to ${MAX_KEEPER_COUNT} a team`],
  ['Captains', 'Yes', 'No'],
  ['Custom scoring formula', 'Yes', 'No'],
] as const;

const CELL = 'px-3 py-3 align-baseline sm:px-5';

/** Setting by setting, including what a league gives up. */
export function MoveComparison() {
  return (
    <div>
      <div className="ground-white border border-border">
        <table className={cn(tableStyles.table, 'table-fixed')}>
          <caption className="sr-only">Ultimate Footy and Statly league settings</caption>
          <colgroup>
            <col className="w-[30%]" />
            <col className="w-[33%]" />
            <col />
          </colgroup>
          <thead>
            <tr className="border-b-2 border-foreground">
              <td />
              {['Ultimate Footy', 'Statly'].map((site) => (
                <th key={site} scope="col" className={cn(CELL, 'font-display font-bold')}>
                  {site}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([setting, ultimateFooty, statly]) => (
              <tr key={setting} className={tableStyles.row}>
                <th scope="row" className={cn(CELL, 'font-normal text-muted-foreground')}>
                  {setting}
                </th>
                <td className={cn(CELL, 'text-balance')}>{ultimateFooty}</td>
                <td className={cn(CELL, 'font-display font-semibold text-balance')}>{statly}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        Ultimate Footy’s prices and features come from ultimatefooty.com.au, 1 January 2027.
      </p>
    </div>
  );
}
