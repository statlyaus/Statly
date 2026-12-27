import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { DAWSON_TRADE, type DawsonSeason, type Pool } from './dawsonExample';
import { f0, f1, f2, f3, f4, POOL_NAME } from './explainerFormat';
import { EXPECTED_SHOWN } from './StintFigures';

/** Tighter sides on a phone, so five columns fit. */
const tight = 'max-sm:px-2 max-[22.4rem]:px-1 max-[22.4rem]:text-xs';

/** How Adelaide was rated in each part, and the slice of the pot each rating earned. */
export function ClubRatings({ d }: { d: DawsonSeason }) {
  const a = d.adelaide;
  // Decimals chosen so every printed sum gives its printed answer, for every season.
  const league = f4(d.leaguePointsPerInside50);
  const scored = f4(a.pointsFor / a.inside50sFor);
  const conceded = f4(a.pointsAgainst / a.inside50sAgainst);
  const rows: { k: Pool; rule: string; working: string }[] = [
    {
      k: 'off',
      rule: 'Points per inside 50, against the competition’s',
      working: `(${f0(a.pointsFor)} ÷ ${f0(a.inside50sFor)}) ÷ ${league} = ${scored} ÷ ${league}`,
    },
    {
      k: 'mid',
      rule: 'Its inside 50s, against its opponents’',
      working: `${f0(a.inside50sFor)} ÷ ${f0(a.inside50sAgainst)}`,
    },
    {
      k: 'def',
      rule: 'Points it gave up per inside 50, against the competition’s',
      working: `2 − (${f0(a.pointsAgainst)} ÷ ${f0(a.inside50sAgainst)}) ÷ ${league} = 2 − ${conceded} ÷ ${league}`,
    },
  ];
  return (
    <ul className="ground-white border border-border">
      {rows.map(({ k, rule, working }) => (
        <li
          key={k}
          className="grid gap-x-8 gap-y-3 border-b border-border p-4 text-sm leading-6 last:border-b-0 lg:grid-cols-[6rem_1fr_6rem_14rem]"
        >
          <h4 className="heading-card">{POOL_NAME[k]}</h4>
          <p>
            {rule}
            <span className="block text-muted-foreground tabular-nums">{working}</span>
          </p>
          <p className="max-lg:flex max-lg:justify-between lg:text-right">
            <span className="text-muted-foreground lg:block">Rating</span>
            <b className="text-base tabular-nums">{f3(a.rating[k])}</b>
          </p>
          <p className="lg:text-right">
            <span className="text-muted-foreground tabular-nums lg:block">
              {f0(d.clubs * 100)} × {f4(a.rating[k])} ÷ {f3(a.allRatings[k])}
            </span>
            <b className="text-base tabular-nums max-lg:float-right">{f1(a.pav[k])} PAV</b>
          </p>
        </li>
      ))}
    </ul>
  );
}

/**
 * How the 67.0 still expected at the end of 2026 is made, season by season. The decimals are the fewest
 * that make each printed row multiply out to its printed answer.
 */
export function ExpectedWorking() {
  const e = DAWSON_TRADE.expected2026;
  return (
    <div className={tableStyles.frame}>
      <table className={tableStyles.table}>
        <caption className="sr-only">Dawson’s expected PAV for each season to come</caption>
        <thead>
          <tr className={tableStyles.headRow}>
            <th scope="col" className={cn(tableStyles.th, tight)}>
              Season
            </th>
            {['Chance still there', 'Games', 'PAV a game', 'Expected PAV'].map((head) => (
              <th key={head} scope="col" className={cn(tableStyles.th, tableStyles.number, tight)}>
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {e.seasons.map((s, i) => (
            <tr key={s.label} className={tableStyles.row}>
              <th scope="row" className={cn(tableStyles.td, tight, 'font-normal')}>
                {s.label}
              </th>
              <td className={cn(tableStyles.td, tableStyles.number, tight)}>
                {f2(s.stillThere * 100)}%
              </td>
              <td className={cn(tableStyles.td, tableStyles.number, tight)}>
                ×&nbsp;{f2(s.games)}
              </td>
              <td className={cn(tableStyles.td, tableStyles.number, tight)}>
                ×&nbsp;{f4(s.pavPerGame)}
              </td>
              <td className={cn(tableStyles.td, tableStyles.number, tight)}>
                {f2(EXPECTED_SHOWN[i] ?? 0)}
              </td>
            </tr>
          ))}
          <tr className={tableStyles.row}>
            <th scope="row" className={cn(tableStyles.td, tight, 'font-normal')}>
              {e.later.label}
            </th>
            <td
              className={cn(tableStyles.td, tableStyles.number, tight, 'text-muted-foreground')}
              colSpan={3}
            >
              Nine seasons, less each year
            </td>
            <td className={cn(tableStyles.td, tableStyles.number, tight)}>
              {f2(EXPECTED_SHOWN.at(-1) ?? 0)}
            </td>
          </tr>
          <tr className="border-t border-foreground font-semibold">
            <th scope="row" className={cn(tableStyles.td, tight)} colSpan={4}>
              Still expected at the end of 2026
            </th>
            <td className={cn(tableStyles.td, tableStyles.number, tight)}>{f2(e.total)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
