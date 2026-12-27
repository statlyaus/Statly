import { cn } from '@/lib/utils';

import { DAWSON_SEASONS, DAWSON_TRADE } from './dawsonExample';
import { f1, lastOf, round, sum, tenthsAddingTo } from './explainerFormat';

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

type Step = { label: string; value: number; shown: number; from: number; played: boolean };

/** Each season as a step that starts where the one before it ended, from 2022 to his expected end. */
export const STINT_STEPS: readonly Step[] = (() => {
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
  let from = 0;
  return [...played, ...ahead].map((step) => {
    const placed = { ...step, from };
    from += step.value;
    return placed;
  });
})();

/** A column a season, and a wider last one because it holds nine. */
const COLUMNS = { gridTemplateColumns: `repeat(${STINT_STEPS.length - 1}, 1fr) 1.8fr` };

/** A year under a chart: ’26 on a phone, 2026 where there is room. */
function ShortYear({ label }: { label: string }) {
  return (
    <>
      <span className="sm:hidden">’{label.slice(2)}</span>
      <span className="max-sm:hidden">{label}</span>
    </>
  );
}

const TOP = 185;
const pc = (v: number) => `${(v / TOP) * 100}%`;

export function StintStaircase() {
  return (
    <figure aria-labelledby="stint-title" className="grid gap-3">
      <figcaption id="stint-title" className="sr-only">
        Dawson’s PAV for Adelaide, season by season: {f1(last.produced)} so far and {f1(last.value)}{' '}
        expected by the time he leaves
      </figcaption>
      <div className="relative h-80 sm:h-[26rem]" aria-hidden="true">
        {[
          { value: last.produced, text: 'so far' },
          { value: last.value, text: 'expected by the time he leaves' },
        ].map(({ value, text }) => (
          <div
            key={text}
            className="absolute inset-x-0 border-t border-foreground"
            style={{ bottom: pc(value) }}
          >
            <span className="absolute bottom-1 left-0 flex items-baseline gap-2 max-[22.4rem]:gap-1">
              <b className="font-display text-3xl leading-none font-black tracking-[-0.04em] max-[22.4rem]:text-2xl sm:text-4xl">
                {f1(value)}
              </b>
              <span className="text-sm">{text}</span>
            </span>
          </div>
        ))}
        <div
          className="absolute inset-0 grid gap-0.5 border-b border-foreground sm:gap-1"
          style={COLUMNS}
        >
          {STINT_STEPS.map((step) => (
            <div key={step.label} className="relative">
              <span
                className={cn(
                  'absolute inset-x-0 text-[0.6875rem] font-semibold tabular-nums max-[22.4rem]:tracking-[-0.06em] sm:text-sm',
                  step.played
                    ? 'flex items-center justify-center bg-primary text-primary-foreground'
                    : 'border-2 border-dashed border-primary bg-accent'
                )}
                style={{ bottom: pc(step.from), height: pc(step.value) }}
              >
                {/* The later steps are thinner than their number, so it hangs under them. */}
                <span
                  className={
                    step.played ? undefined : 'absolute inset-x-0 top-full pt-1 text-center'
                  }
                >
                  {f1(step.shown)}
                </span>
              </span>
            </div>
          ))}
        </div>
      </div>
      <div
        className="grid gap-0.5 text-center text-[0.6875rem] text-muted-foreground tabular-nums sm:gap-1 sm:text-sm"
        style={COLUMNS}
        aria-hidden="true"
      >
        {STINT_STEPS.map(({ label }) => (
          <span key={label}>
            <ShortYear label={label} />
          </span>
        ))}
      </div>
      <ul className="sr-only">
        {STINT_STEPS.map(({ label, shown, played }) => (
          <li key={label}>
            {label}: {f1(shown)} PAV{played ? '' : ' expected'}
          </li>
        ))}
      </ul>
    </figure>
  );
}

/**
 * When each point falls, in years since the trade: seasons a year apart, the draft just after 2022's.
 * Dawson's line has no point of its own at the draft, because nothing about him changed that day.
 */
const dawsonPoints = [
  { x: 0, value: DAWSON_TRADE.dawsonAtTrade },
  ...DAWSON_TRADE.dawsonLine.map(({ value }, i) => ({ x: i + 1, value })),
];
const pickPoints = [
  { x: 0, value: DAWSON_TRADE.pickAtTrade },
  ...DAWSON_TRADE.pickLine.map(({ label, value }) => ({
    x: label === '2022 draft' ? 1.18 : Number(label.slice(-4)) - DAWSON_TRADE.tradeYear,
    value,
  })),
];
const SPAN = DAWSON_TRADE.dawsonLine.length;

const path = (points: readonly { x: number; value: number }[]) =>
  points
    .map(({ x, value }, i) => `${i ? 'L' : 'M'}${(x / SPAN) * 100},${100 - (value / TOP) * 100}`)
    .join(' ');

function Dots({ points, fill }: { points: readonly { x: number; value: number }[]; fill: string }) {
  return points.map(({ x, value }) => (
    <i
      key={x}
      className={cn('absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full', fill)}
      style={{ left: `${(x / SPAN) * 100}%`, bottom: pc(value) }}
    />
  ));
}

export function PickLines() {
  const tradeGap = round(DAWSON_TRADE.pickAtTrade - DAWSON_TRADE.dawsonAtTrade, 1);
  const o = DAWSON_TRADE.pickOutcome;
  const end = lastOf(DAWSON_TRADE.pickLine);
  const drafted = DAWSON_TRADE.pickLine[1];
  return (
    <figure aria-labelledby="lines-title" className="grid gap-3">
      <figcaption id="lines-title" className="sr-only">
        The value of each side from trade day to the end of 2026
      </figcaption>
      <div className="grid grid-cols-[1fr_5.5rem] sm:grid-cols-[1fr_10rem]" aria-hidden="true">
        <div className="relative ml-1 h-80 border-b border-foreground sm:h-96">
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 size-full overflow-visible"
          >
            <path
              d={`${path(dawsonPoints)} ${path([...pickPoints].reverse()).replace('M', 'L')} Z`}
              className="fill-accent"
            />
            {[
              { points: dawsonPoints, stroke: 'stroke-primary' },
              { points: pickPoints, stroke: 'stroke-foreground' },
            ].map(({ points, stroke }) => (
              <path
                key={stroke}
                d={path(points)}
                fill="none"
                className={stroke}
                strokeWidth="4"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          <Dots points={dawsonPoints} fill="bg-primary" />
          <Dots points={pickPoints} fill="bg-foreground" />
          <i
            className="absolute left-0 w-px bg-muted-foreground"
            style={{
              bottom: pc(DAWSON_TRADE.pickAtTrade),
              height: pc(145 - DAWSON_TRADE.pickAtTrade),
            }}
          />
          <Note x={0} value={145} place="above">
            Trade day: Sydney’s side is ahead by {f1(tradeGap)}
          </Note>
          <Note x={1.18} value={drafted.value} place="below">
            2022 draft: projected as pick {o.projectedSlot}, it was used at {o.selection} on{' '}
            {o.player}
          </Note>
        </div>
        <div className="relative h-80 sm:h-96">
          <End value={lastOf(DAWSON_TRADE.dawsonLine).value} tone="text-primary">
            Dawson at Adelaide
          </End>
          <End value={end.value}>
            {o.player} at {o.club}
          </End>
        </div>
      </div>
      <div
        className="relative ml-1 h-5 text-xs text-muted-foreground tabular-nums sm:text-sm"
        aria-hidden="true"
      >
        <div className="absolute inset-y-0 left-0 w-[calc(100%-5.75rem)] sm:w-[calc(100%-10.25rem)]">
          {[DAWSON_TRADE.tradeYear, ...DAWSON_TRADE.dawsonLine.map(({ season }) => season)].map(
            (t, i) => (
              <span
                key={t}
                className={cn('absolute', i > 0 && '-translate-x-1/2')}
                style={{ left: `${(i / SPAN) * 100}%` }}
              >
                <ShortYear label={String(t)} />
              </span>
            )
          )}
        </div>
      </div>
      <p className="sr-only">
        The pick was projected as pick {o.projectedSlot} and used at {o.selection} on {o.player}.
      </p>
      <table className="sr-only">
        <caption>Value of each side in PAV</caption>
        <thead>
          <tr>
            <th scope="col">When</th>
            <th scope="col">Dawson</th>
            <th scope="col">The pick</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Trade day, {DAWSON_TRADE.tradeYear}</th>
            <td>{f1(DAWSON_TRADE.dawsonAtTrade)}</td>
            <td>{f1(DAWSON_TRADE.pickAtTrade)}</td>
          </tr>
          {DAWSON_TRADE.pickLine.map(({ label, value }) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>
                {f1(
                  DAWSON_TRADE.dawsonLine.find(
                    ({ season }) => season === (Number(/\d{4}/u.exec(label)?.[0]) || 0)
                  )?.value ?? 0
                )}
              </td>
              <td>{f1(value)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function Note({
  x,
  value,
  place,
  children,
}: {
  x: number;
  value: number;
  place: 'above' | 'below';
  children: React.ReactNode;
}) {
  const y = pc(value);
  return (
    <span
      className={cn(
        'absolute w-28 text-xs leading-snug sm:w-44 sm:text-sm',
        place === 'below' && 'pt-3'
      )}
      style={{
        left: `${(x / SPAN) * 100}%`,
        ...(place === 'above' ? { bottom: `calc(${y} + 0.25rem)` } : { top: `calc(100% - ${y})` }),
      }}
    >
      {children}
    </span>
  );
}

function End({
  value,
  tone,
  children,
}: {
  value: number;
  tone?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className="absolute left-3 grid translate-y-1/2 gap-1 sm:left-4"
      style={{ bottom: pc(value) }}
    >
      <b
        className={cn(
          'font-display text-2xl leading-none font-black tracking-[-0.04em] sm:text-4xl',
          tone
        )}
      >
        {f1(value)}
      </b>
      <span className="text-xs leading-snug sm:text-sm">{children}</span>
    </span>
  );
}
