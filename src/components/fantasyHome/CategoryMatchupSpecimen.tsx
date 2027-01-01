'use client';

import { useState } from 'react';

import { badgeStyles, chipStyles, resultTone, tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import {
  FANTASY_CATEGORIES,
  formatCategoryValue,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';

type ScoringMode = 'each-category' | 'most-categories';

interface SampleCategoryRow {
  readonly key: FantasyCategoryKey;
  readonly you: number;
  readonly opponent: number;
}

const SAMPLE_ROWS: readonly SampleCategoryRow[] = [
  { key: 'goals', you: 19, opponent: 15 },
  { key: 'scoreInvolvements', you: 91, opponent: 83 },
  { key: 'metresGained', you: 5420, opponent: 5680 },
  { key: 'contestedPossessions', you: 168, opponent: 156 },
  { key: 'clearances', you: 52, opponent: 48 },
  { key: 'tackles', you: 84, opponent: 79 },
  { key: 'intercepts', you: 54, opponent: 47 },
  { key: 'contestedMarks', you: 21, opponent: 21 },
  { key: 'disposalEffPct', you: 74.8, opponent: 76.2 },
];

// Keep the specimen aligned with the canonical 9-category preset.
const ORDERED_ROWS = REAL_DATA_NINE_CATEGORY_PRESET.map((key) => {
  const row = SAMPLE_ROWS.find((item) => item.key === key);
  if (!row) {
    throw new Error(`Missing sample row for ${key}`);
  }
  return row;
});

function rowOutcome(row: SampleCategoryRow): 'win' | 'loss' | 'draw' {
  if (row.you > row.opponent) return 'win';
  if (row.you < row.opponent) return 'loss';
  return 'draw';
}

const OUTCOME_META = {
  win: { letter: 'W', label: 'Won' },
  loss: { letter: 'L', label: 'Lost' },
  draw: { letter: 'D', label: 'Drawn' },
} as const;

export function CategoryMatchupSpecimen({
  teams: [you, opponent] = ['Fitzroy Press', 'Northern Rovers'],
}: {
  /** Your side, then the opponent. */
  readonly teams?: readonly [string, string];
}) {
  const [scoringMode, setScoringMode] = useState<ScoringMode>('each-category');

  const wins = ORDERED_ROWS.filter((row) => rowOutcome(row) === 'win').length;
  const losses = ORDERED_ROWS.filter((row) => rowOutcome(row) === 'loss').length;
  const draws = ORDERED_ROWS.filter((row) => rowOutcome(row) === 'draw').length;

  const ladderSummary =
    scoringMode === 'each-category'
      ? `Adds ${wins}–${losses}–${draws} straight to the ladder`
      : `Awards 1–0 to ${you} for winning the matchup`;

  return (
    <section
      aria-labelledby="sample-matchup-heading"
      className="ground-white border border-border bg-card"
    >
      <div className="border-b border-border px-4 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2
            id="sample-matchup-heading"
            className="font-display text-sm font-extrabold uppercase tracking-[0.08em] text-muted-foreground"
          >
            Round 12 category scorecard
          </h2>
          <span className={badgeStyles({ tone: 'neutral', size: 'sm' })}>Sample matchup</span>
        </div>

        <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
          <div className="border-t-4 border-t-primary pt-2">
            <p className="font-display text-base font-extrabold leading-tight break-words text-foreground sm:text-lg">
              {you}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">Your side</p>
          </div>

          <div className="px-2 text-center">
            <p
              className="font-display text-3xl font-black leading-none tracking-tight text-foreground tabular-nums sm:text-4xl"
              aria-label={`${you} ${wins}, ${opponent} ${losses}, ${draws} drawn`}
            >
              {wins}–{losses}–{draws}
            </p>
          </div>

          <div className="border-t-4 border-t-foreground pt-2 text-right">
            <p className="font-display text-base font-extrabold leading-tight break-words text-foreground sm:text-lg">
              {opponent}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">Opponent</p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
          <div
            role="group"
            aria-label="League scoring format"
            className="flex flex-wrap items-center gap-2"
          >
            <button
              type="button"
              aria-pressed={scoringMode === 'each-category'}
              onClick={() => setScoringMode('each-category')}
              className={chipStyles({ picked: scoringMode === 'each-category' })}
            >
              Each category
            </button>
            <button
              type="button"
              aria-pressed={scoringMode === 'most-categories'}
              onClick={() => setScoringMode('most-categories')}
              className={chipStyles({ picked: scoringMode === 'most-categories' })}
            >
              Most categories
            </button>
          </div>
          <p className="text-xs font-medium text-muted-foreground">{ladderSummary}</p>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className={tableStyles.table}>
          <caption className="sr-only">
            Sample 9-category AFL fantasy matchup between {you} and {opponent}
          </caption>
          <thead>
            <tr className={tableStyles.headRow}>
              <th scope="col" className={cn(tableStyles.th, 'px-4 py-2.5')}>
                Category
              </th>
              <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-3 py-2.5')}>
                <span className="ml-auto line-clamp-2 max-w-16 break-words sm:max-w-28">{you}</span>
              </th>
              <th scope="col" className={cn(tableStyles.th, tableStyles.number, 'px-3 py-2.5')}>
                <span className="ml-auto line-clamp-2 max-w-16 break-words sm:max-w-28">
                  {opponent}
                </span>
              </th>
              <th scope="col" className={cn(tableStyles.th, 'px-4 py-2.5 text-right')}>
                Result
              </th>
            </tr>
          </thead>
          <tbody>
            {ORDERED_ROWS.map((row) => {
              const category = FANTASY_CATEGORIES[row.key];
              const outcome = rowOutcome(row);
              const meta = OUTCOME_META[outcome];
              return (
                <tr key={row.key} className={tableStyles.row}>
                  <td className={cn(tableStyles.td, 'px-4 py-2.5 font-medium text-foreground')}>
                    <span>{category.label}</span>
                    {category.shortLabel ? (
                      <span className="ml-2 font-display text-[0.6875rem] font-bold uppercase tracking-[0.06em] text-muted-foreground">
                        {category.shortLabel}
                      </span>
                    ) : null}
                  </td>
                  <td
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'px-3 py-2.5 font-sans',
                      outcome === 'win' ? 'font-bold text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {category.format === 'percentage'
                      ? formatCategoryValue(row.you, row.key)
                      : row.you.toLocaleString('en-AU')}
                  </td>
                  <td
                    className={cn(
                      tableStyles.td,
                      tableStyles.number,
                      'px-3 py-2.5 font-sans',
                      outcome === 'loss' ? 'font-bold text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {category.format === 'percentage'
                      ? formatCategoryValue(row.opponent, row.key)
                      : row.opponent.toLocaleString('en-AU')}
                  </td>
                  <td className={cn(tableStyles.td, 'px-4 py-2.5 text-right')}>
                    <span
                      className={cn(
                        'inline-flex min-w-7 items-center justify-center px-1.5 py-0.5 font-display text-xs font-extrabold',
                        resultTone[outcome]
                      )}
                    >
                      <span aria-hidden="true">{meta.letter}</span>
                      <span className="sr-only">{meta.label}</span>
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
