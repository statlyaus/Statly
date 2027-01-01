import { ULTIMATE_FOOTY_TEAM_PRICE } from '@/components/fantasyHome/MoveScoreboard';
import { PencilAnswer } from '@/components/fantasyHome/MoveSketches';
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

const UPGRADE = '$99.95 upgrade';

type Answer = { readonly yes?: boolean; readonly detail?: string };
const YES: Answer = { yes: true };
const NO: Answer = { yes: false };

/** The Ultimate Footy column is the feature list on its own site, dated under the table. */
const ROWS: readonly (readonly [setting: string, ultimateFooty: Answer, statly: Answer])[] = [
  ['Custom finals', { detail: UPGRADE }, { yes: true, detail: 'Top 4, 6 or 8' }],
  ['Custom fixture', { detail: UPGRADE }, YES],
  ['Keepers', YES, { yes: true, detail: `Up to ${MAX_KEEPER_COUNT} a team` }],
  [
    'Category scoring',
    YES,
    { yes: true, detail: `${minCategories} to ${maxCategories} from ${categoryCount}` },
  ],
  ['Live and slow drafts', YES, YES],
  ['Autopick and offline drafts', YES, NO],
  ['Captains', YES, NO],
  ['Custom scoring formula', YES, NO],
];

const CELL = 'px-3 py-3.5 align-middle sm:px-6';

function AnswerCell({ answer: { yes, detail } }: { readonly answer: Answer }) {
  return (
    <span className="flex items-center gap-2 sm:gap-3">
      {yes === undefined ? null : (
        <>
          <PencilAnswer yes={yes} className="size-5 sm:size-6" />
          <span className="sr-only">{yes ? 'Yes' : 'No'} </span>
        </>
      )}
      {detail ? <span className="text-balance">{detail}</span> : null}
    </span>
  );
}

/** Setting by setting, including what a league gives up. */
export function MoveComparison() {
  return (
    <div>
      <table className="w-full table-fixed border-collapse text-left text-sm sm:text-base">
        <caption className="sr-only">Ultimate Footy and Statly league settings</caption>
        <colgroup>
          <col className="w-[34%] sm:w-[40%]" />
          <col className="w-[31%] sm:w-[30%]" />
          <col />
        </colgroup>
        <thead>
          <tr>
            <td />
            <th scope="col" className={cn(CELL, 'pt-5 pb-0 align-bottom font-display font-bold')}>
              Ultimate Footy
            </th>
            <th
              scope="col"
              className={cn(CELL, 'ground-cobalt pt-5 pb-0 align-bottom font-display font-bold')}
            >
              Statly
            </th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-b-2 border-foreground">
            <th scope="row" className={cn(CELL, 'pl-0 align-baseline font-semibold sm:pl-0')}>
              Price a team
            </th>
            <td className={cn(CELL, 'heading-hub pt-1 pb-5 align-baseline tabular-nums')}>
              ${ULTIMATE_FOOTY_TEAM_PRICE}
            </td>
            <td
              className={cn(
                CELL,
                'ground-cobalt heading-hub pt-1 pb-5 align-baseline tabular-nums'
              )}
            >
              $0
            </td>
          </tr>
          {ROWS.map(([setting, ultimateFooty, statly]) => (
            <tr key={setting} className="border-b border-input/40">
              <th scope="row" className={cn(CELL, 'pl-0 font-medium text-balance sm:pl-0')}>
                {setting}
              </th>
              <td className={CELL}>
                <AnswerCell answer={ultimateFooty} />
              </td>
              <td className={cn(CELL, 'ground-cobalt font-display font-semibold')}>
                <AnswerCell answer={statly} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-4 text-sm text-muted-foreground">
        Ultimate Footy’s prices and features come from ultimatefooty.com.au, 1 January 2027.
      </p>
    </div>
  );
}
