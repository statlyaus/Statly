import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { DAWSON_TRADE, type Pool } from './dawsonExample';
import { f0, f1, f2, pct, POOL_FILL, POOL_NAME, roundToTotal } from './explainerFormat';
import {
  Bars,
  label,
  lastOf,
  ListPanel,
  SEASON_BARS_TITLE,
  seasonBars,
} from './ExplainerIntroVisuals';
import { disclosureSummary } from '@/components/ui/Disclosure';

export function Stint() {
  const produced = lastOf(DAWSON_TRADE.dawsonLine).produced;
  return (
    <div className="grid gap-6">
      <Bars title={SEASON_BARS_TITLE} bars={seasonBars} />
      <p className="text-[0.9375rem]">
        Five seasons at Adelaide: {seasonBars.map((x) => x.label).join(' + ')} ={' '}
        <strong className="font-display font-bold">{f2(produced)} PAV</strong> produced for the club
        so far.
      </p>
    </div>
  );
}

export function ValueLine() {
  const line = DAWSON_TRADE.dawsonLine;
  const pick = DAWSON_TRADE.pickLine;
  const max = Math.max(...line.map((x) => x.value), ...pick.map((x) => x.value)) * 1.08;
  const last = lastOf(line);
  const lastPick = lastOf(pick);
  const outcome = DAWSON_TRADE.pickOutcome;
  const title = 'Dawson’s value line at Adelaide, end of each season';
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <span className={label}>{title}</span>
        <div data-value-line-bars aria-hidden="true" className="flex h-36 items-end gap-3 pt-5">
          {line.map((x) => (
            <div
              key={x.season}
              className="relative flex flex-1 flex-col-reverse"
              style={{ height: `${(x.value / max) * 100}%` }}
            >
              <span className="bg-primary" style={{ height: `${(x.produced / x.value) * 100}%` }} />
              <span
                className="border-2 border-dashed border-primary bg-accent"
                style={{ height: `${(x.expected / x.value) * 100}%` }}
              />
              <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[0.75rem] font-semibold">
                {f1(x.value)}
              </span>
              <em className="absolute -bottom-5 left-1/2 -translate-x-1/2 text-[0.6875rem] not-italic text-muted-foreground">
                {x.season}
              </em>
            </div>
          ))}
        </div>
        <div className="flex gap-4 pt-5 text-[0.8125rem]" aria-hidden="true">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-3 w-3 bg-primary" />
            Produced so far
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-3 w-3 border-2 border-dashed border-primary bg-accent" />
            Expected still to come
          </span>
        </div>
        <details>
          <summary className={cn(disclosureSummary, 'text-[0.8125rem] text-muted-foreground')}>
            Show the values
          </summary>
          <table className={cn(tableStyles.compactTable, 'mt-2 text-[0.8125rem]')}>
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className={tableStyles.headRow}>
                <th scope="col" className={tableStyles.compactTh}>
                  Season
                </th>
                {['Produced', 'Expected', 'Total'].map((head) => (
                  <th
                    key={head}
                    scope="col"
                    className={cn(tableStyles.compactTh, tableStyles.number)}
                  >
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {line.map((x) => (
                <tr key={x.season} className={tableStyles.row}>
                  <th scope="row" className={cn(tableStyles.compactTd, 'font-normal')}>
                    {x.season}
                  </th>
                  {[x.produced, x.expected, x.value].map((v, i) => (
                    <td key={i} className={cn(tableStyles.compactTd, tableStyles.number)}>
                      {f1(v)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      </div>
      <Ledger
        lines={[
          [
            'Dawson at Adelaide, end of 2026',
            `${f1(last.produced)} + ${f1(last.expected)} = ${f1(last.value)}`,
          ],
          [
            `The pick (${outcome.player} at ${outcome.club}), end of 2026`,
            `${f1(lastPick.produced)} + ${f1(lastPick.expected)} = ${f1(lastPick.value)}`,
          ],
          [
            'Adelaide ahead on this trade by',
            `${f1(last.value)} − ${f1(lastPick.value)} = ${f1(DAWSON_TRADE.adelaideNet2026)}`,
          ],
        ]}
      />
    </div>
  );
}

export function ExpectedView() {
  const e = DAWSON_TRADE.expected2026;
  // Rounded to 2 decimals so the shown parts add up to the shown total.
  const shown = roundToTotal([...e.seasons.map((s) => s.expected), e.later.expected], e.total);
  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto">
        <table className={cn(tableStyles.compactTable, 'text-[0.8125rem]')}>
          <thead>
            <tr className={tableStyles.headRow}>
              <th scope="col" className={tableStyles.compactTh}>
                Season
              </th>
              <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number)}>
                Chance still there
              </th>
              <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number)}>
                Games
              </th>
              <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number)}>
                PAV a game
              </th>
              <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number)}>
                Expected PAV
              </th>
            </tr>
          </thead>
          <tbody>
            {e.seasons.map((s, i) => (
              <tr key={s.label} className={tableStyles.row}>
                <td className={tableStyles.compactTd}>{s.label}</td>
                <td className={cn(tableStyles.compactTd, tableStyles.number)}>
                  {pct(s.stillThere)}
                </td>
                <td className={cn(tableStyles.compactTd, tableStyles.number)}>× {f1(s.games)}</td>
                <td className={cn(tableStyles.compactTd, tableStyles.number)}>
                  × {f2(s.pavPerGame)}
                </td>
                <td className={cn(tableStyles.compactTd, tableStyles.number)}>
                  {f2(shown[i] ?? 0)}
                </td>
              </tr>
            ))}
            <tr className={tableStyles.row}>
              <td className={tableStyles.compactTd}>{e.later.label}</td>
              <td
                className={cn(tableStyles.compactTd, tableStyles.number, 'text-muted-foreground')}
                colSpan={3}
              >
                smaller each year
              </td>
              <td className={cn(tableStyles.compactTd, tableStyles.number)}>
                {f2(shown[shown.length - 1] ?? 0)}
              </td>
            </tr>
            <tr className={cn(tableStyles.row, 'border-t-2 border-t-foreground font-semibold')}>
              <td className={tableStyles.compactTd} colSpan={4}>
                Expected still to come, end of 2026
              </td>
              <td className={cn(tableStyles.compactTd, tableStyles.number)}>{f2(e.total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p className="text-[0.875rem] text-muted-foreground">
        That&apos;s about {f1(e.expectedSeasons)} more seasons and {f0(e.expectedGames)} more games
        at Adelaide, on average. Figures are rounded to two decimals so they add up.
      </p>
    </div>
  );
}

export function PicksView() {
  const last = lastOf(DAWSON_TRADE.pickLine);
  const o = DAWSON_TRADE.pickOutcome;
  const cards: [string, string, string][] = [
    [
      'Before the draft',
      `${f1(DAWSON_TRADE.pickAtTrade)} PAV`,
      `What pick ${o.projectedSlot}, its projected slot at the trade, has usually been worth.`,
    ],
    [
      'At the draft',
      `${f1(DAWSON_TRADE.pickAtDraft)} PAV`,
      `Used at pick ${o.selection} by ${o.club}, so it is valued as pick ${o.selection} and becomes ${o.player}.`,
    ],
    [
      'End of 2026',
      `${f1(last.value)} PAV`,
      `${f1(last.produced)} produced so far by ${o.player} + ${f1(last.expected)} expected still to come.`,
    ],
  ];
  return (
    <div className="grid gap-4">
      <div className="grid gap-2 md:grid-cols-3">
        {cards.map(([head, value, body]) => (
          <div
            key={head}
            className="grid content-start gap-1 border-2 border-foreground bg-card p-3"
          >
            <span className="text-[0.8125rem] text-muted-foreground">{head}</span>
            <span className="font-display text-[1.5rem] font-bold leading-none">{value}</span>
            <span className="text-[0.8125rem] leading-snug">{body}</span>
          </div>
        ))}
      </div>
      <div className="ground-tint grid gap-1 p-4 text-[0.875rem]">
        <b className="font-display">Matched bids</b>
        <span>
          A pick that covered 600 of the 1,000 draft points a bid needed owns 60% of the player
          taken, from the bid on.
        </span>
      </div>
      <Ledger
        lines={[
          ['Adelaide, end of 2026', `+${f1(DAWSON_TRADE.adelaideNet2026)}`],
          ['Sydney, end of 2026', `−${f1(DAWSON_TRADE.adelaideNet2026)}`],
          ['The two always add to zero', '0.0'],
        ]}
      />
    </div>
  );
}

export function FinalView() {
  return (
    <ListPanel
      head="Keep in mind"
      ground="ground-stone"
      items={[
        'A value marked * is not in yet, usually a pick Statly has not traced through the draft. Totals leave it out until it is.',
        "These are Statly's numbers. No club or the AFL has endorsed them.",
      ]}
    />
  );
}

export function Misses() {
  return (
    <ListPanel
      head="Where it falls short"
      ground="ground-stone"
      items={[
        'Close calls between two players can go either way.',
        "Pure shutdown defenders can be underrated. HPN's own example is Darren Glass.",
        'It is harder to earn value in a weak team than a strong one.',
        "It only sees the stats in its formula. Things like pressure acts and leadership aren't in it.",
      ]}
    />
  );
}

/* ---------- Shared pieces ---------- */

export function Ledger({ lines }: { lines: readonly [string, string][] }) {
  return (
    <dl className="grid text-[0.9375rem]">
      {lines.map(([name, value], i) => (
        <div
          key={name}
          className={`flex justify-between gap-4 py-1.5 ${i === lines.length - 1 ? 'border-t-2 border-foreground font-semibold' : 'border-t border-muted'}`}
        >
          <dt>{name}</dt>
          <dd className="text-right">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Tally({
  label: head,
  items,
  total,
}: {
  label: string;
  items: readonly { k: Pool; value: string | null }[];
  total: string | null;
}) {
  return (
    <div className="grid gap-2">
      <span className={label}>{head}</span>
      <div className="flex flex-wrap gap-2 text-[0.875rem]">
        {items.map(({ k, value }) => (
          <span
            key={k}
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 ${value ? 'border-foreground' : 'border-dashed border-border text-muted-foreground'}`}
          >
            <i
              className={`inline-block h-2.5 w-2.5 ${POOL_FILL[k]} ${value ? '' : 'opacity-30'}`}
            />
            {POOL_NAME[k]} {value ?? '—'}
          </span>
        ))}
        {total && (
          <span className="inline-flex items-center border border-foreground bg-foreground px-2.5 py-1 font-semibold text-background">
            Club total {total}
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * The rating scale's ends: 0.75 to 1.25 about the competition's 1.00, widened in steps of 0.05 when a
 * rating falls outside, so the dot is never pinned silently at an edge.
 */
export function scaleRange(value: number): { lo: number; hi: number } {
  const half = Math.max(0.25, Math.ceil(Math.round(Math.abs(value - 1) * 2000) / 100) / 20);
  return { lo: 1 - half, hi: 1 + half };
}

export function Scale({ value, fill }: { value: number; fill: string }) {
  const { lo, hi } = scaleRange(value);
  const pos = ((value - lo) / (hi - lo)) * 100;
  return (
    <div className="relative h-10" aria-hidden="true">
      <div className="absolute inset-x-0 top-[15px] h-1 bg-muted" />
      <div className="absolute bottom-3 left-1/2 top-1 w-0.5 bg-muted-foreground" />
      {/* End ticks, so each end label sits under the end it names. */}
      <div className="absolute left-0 top-3 h-2.5 w-px bg-muted-foreground" />
      <div className="absolute right-0 top-3 h-2.5 w-px bg-muted-foreground" />
      <div
        data-scale-dot=""
        className={`absolute top-2 h-[18px] w-[18px] -translate-x-1/2 rounded-full border-[2.5px] border-foreground ${fill}`}
        style={{ left: `${Number(pos.toFixed(2))}%` }}
      />
      <span
        data-scale-end=""
        className="absolute left-0 top-[26px] whitespace-nowrap text-[0.6875rem] text-muted-foreground"
      >
        {lo.toFixed(2)}
      </span>
      <span className="absolute left-1/2 top-[26px] -translate-x-1/2 whitespace-nowrap text-[0.6875rem] text-muted-foreground">
        1.00 = competition
      </span>
      <span
        data-scale-end=""
        className="absolute right-0 top-[26px] whitespace-nowrap text-[0.6875rem] text-muted-foreground"
      >
        {hi.toFixed(2)}
      </span>
    </div>
  );
}
