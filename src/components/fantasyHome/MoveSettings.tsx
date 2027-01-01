import { PencilLoop } from '@/components/fantasyHome/MoveSketches';
import { MAX_KEEPER_COUNT } from '@/lib/keeperRules';
import { LEAGUE_CONSTRAINTS } from '@/types/leagues';
import {
  FANTASY_CATEGORIES,
  isSelectableFantasyCategory,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

const { min: minCategories, max: maxCategories } = LEAGUE_CONSTRAINTS.categories;
const startingCategories: readonly FantasyCategoryKey[] = REAL_DATA_NINE_CATEGORY_PRESET;

type Setting = {
  readonly name: string;
  readonly limit?: string;
  readonly options: readonly string[];
  /** What the new league form and the league's settings start on. */
  readonly starts: readonly string[];
};

const categoryName = (key: FantasyCategoryKey) => {
  const { label } = FANTASY_CATEGORIES[key];
  return label.charAt(0) + label.slice(1).toLowerCase();
};

export const MOVE_SETTINGS: readonly Setting[] = [
  {
    name: 'Scoring categories',
    limit: `Choose ${minCategories} to ${maxCategories}`,
    options: (Object.keys(FANTASY_CATEGORIES) as FantasyCategoryKey[])
      .filter(isSelectableFantasyCategory)
      .map(categoryName),
    starts: startingCategories.map(categoryName),
  },
  {
    name: 'Ladder points',
    options: ['Every category counts', 'Most categories wins the round'],
    starts: ['Every category counts'],
  },
  {
    name: 'Finals',
    options: ['No finals', 'Top 4', 'Top 6', 'Top 8'],
    starts: ['No finals'],
  },
  {
    name: 'Fixture',
    options: ['Made for you', 'Set by the commissioner'],
    starts: ['Made for you'],
  },
  { name: 'Draft order', options: ['Snake', 'Linear'], starts: ['Snake'] },
  {
    name: 'Time for each pick',
    options: ['15 seconds', '1 minute', '2 minutes', '10 minutes', '1 hour', '24 hours'],
    starts: ['2 minutes'],
  },
  {
    name: 'Keepers',
    options: ['None', `Up to ${MAX_KEEPER_COUNT} a team`],
    starts: ['None'],
  },
  {
    name: 'Waivers',
    options: ['Priority order', 'Blind bids from a season budget'],
    starts: ['Priority order'],
  },
];

/** The league's settings as a form, with the ones a new league starts on circled in pencil. */
export function MoveSettings() {
  return (
    <dl className="ground-white border-t-2 border-foreground px-4 sm:px-6">
      {MOVE_SETTINGS.map(({ name, limit, options, starts }) => (
        <div
          key={name}
          className="grid gap-x-8 gap-y-3 border-b border-border py-5 last:border-b-0 md:grid-cols-[12rem_minmax(0,1fr)]"
        >
          <dt className="font-display font-bold">
            {name}
            {limit ? (
              <span className="block font-sans text-sm font-normal text-muted-foreground">
                {limit}
              </span>
            ) : null}
          </dt>
          <dd>
            <ul className="flex flex-wrap gap-x-7 gap-y-4">
              {options.map((option, index) => {
                const isStart = starts.includes(option);
                return (
                  <li key={option} className={isStart ? 'relative font-semibold' : undefined}>
                    {option}
                    {isStart ? (
                      <>
                        <span className="sr-only"> (to start with)</span>
                        <PencilLoop
                          variant={index}
                          className="absolute -inset-x-3 -inset-y-1 h-[calc(100%+0.5rem)] w-[calc(100%+1.5rem)] text-primary"
                        />
                      </>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </dd>
        </div>
      ))}
    </dl>
  );
}
