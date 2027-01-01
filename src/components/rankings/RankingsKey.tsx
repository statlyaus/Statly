import type { CSSProperties, ReactNode } from 'react';

import { cn } from '@/lib/utils';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

import type { RankingsCategoryColumn } from './RankingsTableRow';
import { formatZScore, type RankingsWorkbenchRow } from './rankingsWorkbenchModel';
import { STAT_TIER_STYLES } from './statTiers';

/** One stretch of the scale, as wide as the Z-scores it covers. */
const SCALE = [
  { sample: '2.1', meaning: 'Far worse', tier: 'weak', width: 'w-1/4' },
  { sample: '4.8', meaning: 'Around average', tier: 'typical', width: 'w-1/2' },
  { sample: '7.2', meaning: 'Far better', tier: 'standout', width: 'w-1/4' },
] as const;
const TICKS = ['−2', '−1', '0', '+1', '+2'];

function Section({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}): React.JSX.Element {
  return (
    <section className={className}>
      <h2 className="mb-3 text-base font-bold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

/**
 * What the table's numbers mean, shown with the numbers themselves: a scale in the table's own type,
 * and the sum behind the first player on the list.
 */
export function RankingsKey({
  categoryColumns,
  puntedSet,
  example,
}: {
  categoryColumns: readonly RankingsCategoryColumn[];
  puntedSet: ReadonlySet<FantasyCategoryKey>;
  /** The first player on the list, or none when the list is empty. */
  example: RankingsWorkbenchRow | undefined;
}): React.JSX.Element {
  return (
    <div className="mt-4 grid gap-x-12 gap-y-8 border-y-[1.5px] border-foreground py-5 md:grid-cols-2 print:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_13rem]">
      <Section title="Bold and grey numbers">
        <div className="px-3">
          <div className="flex text-center">
            {SCALE.map(({ sample, meaning, tier, width }) => (
              <div key={tier} className={width}>
                <span
                  aria-hidden="true"
                  className={cn('block text-2xl tabular-nums', STAT_TIER_STYLES[tier])}
                >
                  {sample}
                </span>
                <span className="block text-sm text-foreground">{meaning}</span>
              </div>
            ))}
          </div>
          <div
            aria-hidden="true"
            className="mt-2 grid grid-cols-4 border-t-[1.5px] border-foreground"
          >
            {TICKS.slice(0, -1).map((tick) => (
              <span
                key={tick}
                className="h-2 border-l-[1.5px] border-foreground last:border-r-[1.5px]"
              />
            ))}
          </div>
          <div
            aria-hidden="true"
            className="flex justify-between text-xs tabular-nums text-muted-foreground"
          >
            {TICKS.map((tick) => (
              <span key={tick} className="w-6 text-center first:-ml-3 last:-mr-3">
                {tick}
              </span>
            ))}
          </div>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          The scale is the Z-score: how far a player sits from the league average in one stat. Few
          games pull it towards 0. A blank means there is no data.
        </p>
      </Section>

      {example ? (
        <Section title="How Total Z adds up">
          <p className="mb-2 text-sm text-foreground">
            {example.player.playerName}, ranked {example.effectiveRank}
          </p>
          <ul
            className="flex flex-wrap gap-y-2"
            style={{ '--per-line': Math.min(categoryColumns.length, 9) } as CSSProperties}
          >
            {categoryColumns.map(({ key, label, shortLabel }) => {
              const z = example.player.categories[key]?.zScore ?? null;
              const isPunted = puntedSet.has(key);
              return (
                <li
                  key={key}
                  className="w-[max(1.9rem,calc(100%/var(--per-line)))] text-right tabular-nums"
                >
                  <abbr title={label} className="block text-xs text-muted-foreground no-underline">
                    {shortLabel}
                  </abbr>
                  <span
                    className={cn(
                      'block text-sm tracking-tight text-foreground',
                      isPunted && 'text-muted-foreground line-through'
                    )}
                  >
                    {z === null ? <span className="sr-only">no data</span> : formatZScore(z)}
                  </span>
                  {isPunted ? <span className="sr-only">left out</span> : null}
                </li>
              );
            })}
          </ul>
          <p className="mt-2 flex items-baseline justify-between border-t-[1.5px] border-foreground pt-1.5 text-sm text-foreground">
            Total Z
            <span className="text-2xl font-bold tabular-nums">
              {example.effectiveOverall.toFixed(1)}
            </span>
          </p>
          <p className="mt-3 text-sm text-muted-foreground">
            The highest total ranks first. Leave out a stat you do not plan to win and everyone is
            ranked again without it: “up 3” means a player gained three places.
          </p>
        </Section>
      ) : null}

      <Section title="Stat names" className="md:max-lg:col-span-2 print:col-span-2">
        <dl className="text-sm md:max-lg:columns-3 print:columns-3">
          {categoryColumns.map(({ key, label, shortLabel, isLowWins }) => (
            <div key={key} className="flex break-inside-avoid pb-1">
              <dt className="w-10 flex-none font-semibold text-foreground">{shortLabel}</dt>
              <dd className="text-muted-foreground">
                {label}
                {isLowWins ? ' (lower is better)' : ''}
              </dd>
            </div>
          ))}
        </dl>
      </Section>
    </div>
  );
}
