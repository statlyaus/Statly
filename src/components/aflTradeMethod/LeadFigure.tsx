import { JumperImage } from '@/components/ui/PremadeImage';
import { cn } from '@/lib/utils';

import { DAWSON_SEASONS, DAWSON_TRADE } from './dawsonExample';
import { f1, f2, lastOf, round } from './explainerFormat';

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

/** The part of the PAV scale the chart shows, and where a value or a point in time sits on it, in %. */
const LOW = 40;
const HIGH = 180;
const y = (value: number) => ((HIGH - value) / (HIGH - LOW)) * 100;
const x = (index: number) => (index / (LEAD_POINTS.length - 1)) * 100;
const path = (points: readonly (readonly [number, number])[]) =>
  points.map(([px, py]) => `${round(px, 3)},${round(py, 3)}`).join(' ');

const dawsonPath = LEAD_POINTS.map(({ dawson }, i) => [x(i), y(dawson)] as const);
const pickPath = LEAD_POINTS.map(({ pick }, i) => [x(i), y(pick)] as const);

const end = lastOf(LEAD_POINTS);
const best = DAWSON_SEASONS.reduce((top, s) => (s.dawson.total > top.dawson.total ? s : top));
const bestIndex = LEAD_POINTS.findIndex(({ label }) => label === String(best.season));
const draftIndex = LEAD_POINTS.findIndex(({ label }) => label === 'Draft');

const SIDES = [
  { club: 'Adelaide', name: 'Dawson', value: end.dawson, text: 'text-primary' },
  { club: 'Sydney', name: 'The pick', value: end.pick, text: '' },
] as const;

const note = 'absolute text-xs leading-tight font-semibold whitespace-nowrap sm:text-sm';

/** One side's jumper and what it is worth now: at the end of its line, or over the chart on a phone. */
function SideTotal({ club, name, value, text }: (typeof SIDES)[number]) {
  return (
    <div className="flex items-center gap-3 text-sm leading-tight">
      <JumperImage
        src={`/brand/jumpers/${club.toLowerCase()}.webp`}
        sizes="40px"
        data-illustration=""
        className="block h-auto w-10"
      />
      <span className="grid">
        <span className="text-muted-foreground">{club}</span>
        {name}
        <b className={cn('font-display text-2xl leading-none font-black', text)}>{f1(value)}</b>
      </span>
    </div>
  );
}

/** Both sides of the trade over time. The filled gap between the lines is the lead. */
export function LeadLines() {
  return (
    <figure aria-labelledby="lead-title" className="grid gap-3">
      <figcaption id="lead-title" className="sr-only">
        Dawson’s value to Adelaide and the pick’s value, from trade day to the end of 2026
      </figcaption>
      <div className="mb-4 grid grid-cols-2 gap-4 sm:hidden" aria-hidden="true">
        {SIDES.map((side) => (
          <SideTotal key={side.club} {...side} />
        ))}
      </div>
      <div className="mr-6 ml-4 sm:mr-44 sm:ml-10" aria-hidden="true">
        <div className="relative h-88 sm:h-112">
          <svg
            className="absolute inset-0 size-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polygon
              className="fill-primary/20"
              points={path([...dawsonPath, ...[...pickPath].reverse()])}
            />
            {LEAD_POINTS.map(({ when, dawson, pick }, i) => (
              <line
                key={when}
                className="stroke-foreground/30"
                vectorEffect="non-scaling-stroke"
                x1={x(i)}
                x2={x(i)}
                y1={y(Math.min(dawson, pick))}
                y2={100}
              />
            ))}
            <polyline
              className="fill-none stroke-foreground"
              strokeWidth={4}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              points={path(pickPath)}
            />
            <polyline
              className="fill-none stroke-primary"
              strokeWidth={4}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              points={path(dawsonPath)}
            />
          </svg>
          {LEAD_POINTS.map(({ when, dawson, pick, lead }, i) => {
            const last = i === LEAD_POINTS.length - 1;
            return (
              <div key={when}>
                {[
                  { value: dawson, fill: 'bg-primary' },
                  { value: pick, fill: 'bg-foreground' },
                ].map(({ value, fill }) => (
                  <i
                    key={fill}
                    data-illustration=""
                    className={cn(
                      'absolute size-3 -translate-1/2 rounded-full border-2 border-background sm:size-4',
                      fill
                    )}
                    style={{ left: `${x(i)}%`, top: `${y(value)}%` }}
                  />
                ))}
                <span
                  className={cn(
                    'absolute grid text-xs leading-tight font-semibold sm:text-sm',
                    lead < 0 ? 'translate-y-3 bg-background' : '-translate-1/2 text-center',
                    // Clear of the line climbing past its left side.
                    i === 1 && 'ml-2 sm:ml-3',
                    last && 'bg-primary px-1.5 py-1 text-primary-foreground sm:px-3'
                  )}
                  style={{
                    left: lead < 0 ? '-0.5rem' : `${x(i)}%`,
                    top: `${lead < 0 ? y(dawson) : y((dawson + pick) / 2)}%`,
                  }}
                >
                  {lead < 0 && 'Sydney'}
                  {/* Named once, at his best season, where the gap has room for it. */}
                  {i === bestIndex && 'Adelaide'}
                  <b className="font-display text-sm leading-none tabular-nums sm:text-2xl sm:font-extrabold sm:tracking-[-0.03em]">
                    +{f1(Math.abs(lead))}
                  </b>
                </span>
              </div>
            );
          })}
          <span
            className={cn(note, '-translate-x-1/2 translate-y-4 bg-background px-1')}
            style={{ left: `${x(draftIndex)}%`, top: `${y(LEAD_POINTS[draftIndex]!.pick)}%` }}
          >
            Slips to {DAWSON_TRADE.pickOutcome.selection}
          </span>
          <span
            className={cn(note, 'text-primary')}
            style={{
              right: `${100 - x(bestIndex)}%`,
              bottom: `calc(${100 - y(LEAD_POINTS[bestIndex]!.dawson)}% + 0.75rem)`,
            }}
          >
            Best Adelaide season, {f1(best.dawson.total)}
          </span>
          {SIDES.map((side) => (
            <div
              key={side.club}
              className="absolute left-full ml-12 -translate-y-1/2 max-sm:hidden"
              style={{ top: `${y(side.value)}%` }}
            >
              <SideTotal {...side} />
            </div>
          ))}
        </div>
        <div className="relative mt-2 h-5 text-xs text-muted-foreground tabular-nums sm:text-sm">
          {LEAD_POINTS.map(({ when, label }, i) => (
            <span key={when} className="absolute -translate-x-1/2" style={{ left: `${x(i)}%` }}>
              {label}
            </span>
          ))}
        </div>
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
