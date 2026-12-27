'use client';

import Link from 'next/link';
import type { ReactElement } from 'react';

import { focusOutline, tableStyles } from '@/components/ui/controlStyles';
import { getTeamAbbreviation, getTeamName } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';
import type { LadderRow } from '@/server/aflFixture/loadMatch';

import { ClubGuernsey } from './ClubGuernsey';
import { clubFixtureHref } from './fixtureLinks';
import { useFixturePreferences } from './fixturePreferences';
import { OutcomeBadge } from './PastMatchList';

const NUMBER = cn(tableStyles.td, tableStyles.number, 'px-2 sm:px-4');
const HEAD = cn(tableStyles.th, 'px-2 text-right sm:px-4');

export function LadderTable({ rows }: { readonly rows: readonly LadderRow[] }): ReactElement {
  const { club: yours } = useFixturePreferences();
  return (
    <div className={tableStyles.frame}>
      <table className={tableStyles.table}>
        <thead>
          <tr className={tableStyles.headRow}>
            <th scope="col" className={cn(tableStyles.th, 'w-10 px-2 text-right sm:px-4')}>
              <span className="sr-only">Position</span>
            </th>
            <th scope="col" className={cn(tableStyles.th, 'px-2')}>
              Club
            </th>
            <th scope="col" className={HEAD}>
              <abbr title="Played">P</abbr>
            </th>
            <th scope="col" className={HEAD}>
              <abbr title="Won">W</abbr>
            </th>
            <th scope="col" className={HEAD}>
              <abbr title="Lost">L</abbr>
            </th>
            <th scope="col" className={cn(HEAD, 'max-sm:hidden')}>
              <abbr title="Drawn">D</abbr>
            </th>
            <th scope="col" className={HEAD}>
              <abbr title="Percentage: points scored for every 100 conceded">%</abbr>
            </th>
            <th scope="col" className={HEAD}>
              <abbr title="Premiership points">Pts</abbr>
            </th>
            <th scope="col" className={cn(tableStyles.th, 'max-md:hidden')}>
              Last five
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={row.club}
              className={cn(
                tableStyles.row,
                yours && getTeamName(yours) === row.club && 'ground-sun bg-background'
              )}
            >
              <td className={cn(NUMBER, 'text-muted-foreground')}>{row.rank}</td>
              <th scope="row" className="px-2 py-1 font-display text-base font-bold">
                <Link
                  href={clubFixtureHref(row.club)}
                  className={cn(
                    'inline-flex min-h-11 items-center gap-2 text-foreground hover:underline sm:gap-3',
                    focusOutline
                  )}
                >
                  <ClubGuernsey club={row.club} className="w-7" />
                  <span className="max-sm:sr-only">{row.club}</span>
                  <span aria-hidden="true" className="sm:hidden">
                    {getTeamAbbreviation(row.club)}
                  </span>
                </Link>
              </th>
              <td className={NUMBER}>{row.played}</td>
              <td className={NUMBER}>{row.wins}</td>
              <td className={NUMBER}>{row.losses}</td>
              <td className={cn(NUMBER, 'max-sm:hidden')}>{row.draws}</td>
              <td className={NUMBER}>{row.played > 0 ? row.percentage.toFixed(1) : '–'}</td>
              <td className={cn(NUMBER, 'font-bold')}>{row.premiershipPoints}</td>
              <td className={cn(tableStyles.td, 'max-md:hidden')}>
                <span className="flex gap-1">
                  {row.form.map((result, index) => (
                    // Results have no identity of their own and never reorder.
                    // eslint-disable-next-line react/no-array-index-key -- as above
                    <OutcomeBadge key={index} result={result} />
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
