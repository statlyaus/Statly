import { cn } from '@/lib/utils';

import { DAWSON_SEASONS, DAWSON_TRADE } from './dawsonExample';
import { f1, f2, lastOf, round, sum, tenthsAddingTo } from './explainerFormat';

const expected = DAWSON_TRADE.expected2026;
const last = lastOf(DAWSON_TRADE.dawsonLine);

/**
 * His expected PAV for each season to come, at the 2 decimals the page prints. The nine-season lump
 * takes the last hundredth, so each season still multiplies out and the column still adds up.
 */
export const EXPECTED_SHOWN: readonly number[] = (() => {
  const seasons = expected.seasons.map((s) => round(s.expected, 2));
  return [...seasons, round(round(expected.total, 2) - sum(seasons), 2)];
})();

type StintSeason = { label: string; value: number; shown: number; played: boolean };

/** Each season's own PAV, 2022 to 2032, then 2033 to 2041 as one entry. */
export const STINT_SEASONS: readonly StintSeason[] = (() => {
  const played = DAWSON_SEASONS.map(({ season, dawson }) => ({
    label: String(season),
    value: dawson.total,
    shown: round(dawson.total, 1),
    played: true,
  }));
  const tenths = tenthsAddingTo(expected.total, EXPECTED_SHOWN);
  const ahead = [...expected.seasons.map((s) => s.label), expected.later.label].map((label, i) => ({
    label,
    value: EXPECTED_SHOWN[i] ?? 0,
    shown: tenths[i] ?? 0,
    played: false,
  }));
  return [...played, ...ahead];
})();

const PLAYED = STINT_SEASONS.filter(({ played }) => played).length;
const LATER_SEASONS = 9;
/** A column a season, and a wider last one because it holds nine. */
const COLUMNS = {
  gridTemplateColumns: `repeat(${STINT_SEASONS.length - 1}, minmax(0, 1fr)) minmax(0, 1.8fr)`,
};

/** A year under a chart: ’26 on a phone, 2026 where there is room. */
function ShortYear({ label }: { label: string }) {
  return (
    <>
      <span className="sm:hidden">’{label.slice(2)}</span>
      <span className="max-sm:hidden">{label}</span>
    </>
  );
}

const small = 'text-[0.6875rem] tabular-nums sm:text-sm';

/** One column a season on one baseline, with the seasons played and still to come added up under it. */
export function StintColumns() {
  const top = 28;
  // Nine later seasons share one column, drawn and labelled at their average.
  const isLater = ({ label }: StintSeason) => label === expected.later.label;
  const height = (s: StintSeason) =>
    `${((isLater(s) ? s.value / LATER_SEASONS : s.value) / top) * 100}%`;
  const totals = [
    { value: last.produced, text: 'so far', span: PLAYED, rule: 'border-primary' },
    {
      value: last.expected,
      text: 'expected before he leaves',
      span: STINT_SEASONS.length - PLAYED,
      rule: 'border-dashed border-primary',
    },
  ];
  return (
    <figure aria-labelledby="stint-title" className="grid gap-2">
      <figcaption id="stint-title" className="sr-only">
        Dawson’s PAV for Adelaide, season by season: {f1(last.produced)} so far and{' '}
        {f1(last.expected)} still expected
      </figcaption>
      <div
        className="grid h-56 items-end gap-1 border-b border-foreground sm:h-80 sm:gap-2"
        style={COLUMNS}
        aria-hidden="true"
      >
        {STINT_SEASONS.map((season) => (
          <div key={season.label} className="flex h-full flex-col justify-end">
            <span
              className={cn(
                'pb-1 text-center font-display font-bold max-[22.4rem]:tracking-[-0.06em]',
                small
              )}
            >
              {isLater(season)
                ? `${LATER_SEASONS} × ${f1(season.shown / LATER_SEASONS)}`
                : f1(season.shown)}
            </span>
            <span
              className={
                season.played
                  ? 'shrink-0 bg-primary'
                  : 'shrink-0 border border-b-0 border-dashed border-primary bg-accent'
              }
              style={{ height: height(season) }}
            />
          </div>
        ))}
      </div>
      <div
        className={cn(
          'grid gap-1 text-center whitespace-nowrap text-muted-foreground max-[22.4rem]:tracking-[-0.06em] sm:gap-2',
          small
        )}
        style={COLUMNS}
        aria-hidden="true"
      >
        {STINT_SEASONS.map(({ label }) => (
          <span key={label}>
            <ShortYear label={label} />
          </span>
        ))}
      </div>
      <div className="mt-2 grid gap-1 sm:gap-2" style={COLUMNS} aria-hidden="true">
        {totals.map(({ value, text, span, rule }) => (
          <p
            key={text}
            className={cn('border-t-4 pt-3', rule)}
            style={{ gridColumn: `span ${span}` }}
          >
            <b className="block font-display text-3xl leading-none font-black tracking-[-0.04em] sm:text-5xl">
              {f1(value)}
            </b>
            <span className="mt-1 block text-sm sm:text-base">{text}</span>
          </p>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        {lastOf(STINT_SEASONS).label} is nine seasons, {f1(lastOf(STINT_SEASONS).shown)} in all.
      </p>
      <ul className="sr-only">
        {STINT_SEASONS.map(({ label, shown, played }) => (
          <li key={label}>
            {label}: {f1(shown)} PAV{played ? '' : ' expected'}
          </li>
        ))}
      </ul>
    </figure>
  );
}

type LeadPoint = { label: string; when: string; dawson: number; pick: number; lead: number };

/** Adelaide's lead on the trade each time it was valued: trade day, the draft and each season's end. */
export const LEAD_POINTS: readonly LeadPoint[] = (() => {
  const point = (label: string, when: string, dawson: number, pick: number) => ({
    label,
    when,
    dawson,
    pick,
    lead: round(dawson - pick, 2),
  });
  return [
    point('Trade', 'Trade day, 2021', DAWSON_TRADE.dawsonAtTrade, DAWSON_TRADE.pickAtTrade),
    ...DAWSON_TRADE.pickLine.map(({ label, value }) => {
      const year = /\d{4}/u.exec(label)?.[0] ?? '';
      const dawson = DAWSON_TRADE.dawsonLine.find(({ season }) => String(season) === year);
      return point(label.endsWith('draft') ? 'Draft' : year, label, dawson?.value ?? 0, value);
    }),
  ];
})();

/** The lead as a margin chart: up when Adelaide are ahead, down when Sydney are. */
export function LeadColumns() {
  const up = 46;
  const down = 8;
  const zero = (down / (up + down)) * 100;
  const pc = (v: number) => (Math.abs(v) / (up + down)) * 100;
  return (
    <figure aria-labelledby="lead-title" className="grid gap-2">
      <figcaption id="lead-title" className="sr-only">
        Adelaide’s lead over Sydney on this trade, from trade day to the end of 2026
      </figcaption>
      <ul className="mb-4 flex flex-wrap gap-x-6 gap-y-1 text-sm sm:text-base" aria-hidden="true">
        {[
          { fill: 'bg-primary', text: 'Adelaide ahead' },
          { fill: 'bg-foreground', text: 'Sydney ahead' },
        ].map(({ fill, text }) => (
          <li key={text} className="flex items-center gap-2">
            <i className={cn('size-3', fill)} />
            {text}
          </li>
        ))}
      </ul>
      <div className="relative h-64 sm:h-88" aria-hidden="true">
        <div className="grid h-full grid-cols-7 gap-1 sm:gap-6">
          {LEAD_POINTS.map(({ when, lead }) => {
            const ahead = lead >= 0;
            return (
              <div key={when} className="relative">
                <span
                  className={cn('absolute inset-x-0', ahead ? 'bg-primary' : 'bg-foreground')}
                  style={{ bottom: `${ahead ? zero : zero - pc(lead)}%`, height: `${pc(lead)}%` }}
                />
                <span
                  className="absolute inset-x-0 pb-1 text-center font-display text-sm font-bold tabular-nums sm:text-xl"
                  style={
                    ahead ? { bottom: `${zero + pc(lead)}%` } : { top: `${100 - zero + pc(lead)}%` }
                  }
                >
                  {f1(Math.abs(lead))}
                </span>
              </div>
            );
          })}
        </div>
        <i
          className="absolute inset-x-0 border-t border-foreground"
          style={{ bottom: `${zero}%` }}
        />
      </div>
      <div
        className={cn('grid grid-cols-7 gap-1 text-center text-muted-foreground sm:gap-6', small)}
        aria-hidden="true"
      >
        {LEAD_POINTS.map(({ when, label }) => (
          <span key={when}>{label}</span>
        ))}
      </div>
      {/* The wrapper clips it: a table ignores the 1px width that sr-only sets. */}
      <div className="sr-only">
        <table>
          <caption>Value of each side in PAV</caption>
          <thead>
            <tr>
              <th scope="col">When</th>
              <th scope="col">Dawson</th>
              <th scope="col">The pick</th>
              <th scope="col">Adelaide’s lead</th>
            </tr>
          </thead>
          <tbody>
            {LEAD_POINTS.map(({ when, dawson, pick, lead }) => (
              <tr key={when}>
                <th scope="row">{when}</th>
                <td>{f2(dawson)}</td>
                <td>{f2(pick)}</td>
                <td>{f2(lead)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
