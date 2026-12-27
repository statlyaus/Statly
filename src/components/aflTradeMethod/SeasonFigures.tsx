import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import type { DawsonSeason, Pool } from './dawsonExample';
import { f0, f1, f2, f3, ordinal, POOL_FILL, POOL_NAME, POOLS, sum } from './explainerFormat';
import { scoreSheet } from './scoreSheet';

/** His season total, and where it falls among everyone who played 10 or more games that season. */
export function SeasonNumber({ d }: { d: DawsonSeason }) {
  const { rank } = d;
  const top = 32;
  const at = (v: number) => `${(v / top) * 100}%`;
  const marks = [
    { name: 'Middle player', value: rank.median },
    { name: 'Top 10% starts', value: rank.tenth },
    { name: 'Highest', value: rank.top },
  ];
  return (
    <figure
      className="grid items-end gap-x-12 gap-y-8 lg:grid-cols-[4fr_8fr]"
      aria-labelledby="season-number-title"
    >
      <figcaption id="season-number-title" className="sr-only">
        Dawson’s PAV in {d.season} against every player with 10 or more games
      </figcaption>
      <div className="grid gap-4">
        <span className="font-display text-[7rem] leading-[0.8] font-black tracking-[-0.05em] sm:text-[9rem]">
          {f1(d.dawson.total)}
        </span>
        <p className="text-base leading-6">
          PAV from {d.games} games in {d.season}
        </p>
      </div>
      <div>
        <div className="relative h-24" aria-hidden="true">
          <div className="absolute inset-x-0 top-10 h-3 bg-foreground/25" />
          <div
            className="absolute top-10 left-0 h-3 bg-foreground"
            style={{ width: at(d.dawson.total) }}
          />
          <span
            className="absolute top-0 -translate-x-1/2 font-display text-sm font-bold"
            style={{ left: at(d.dawson.total) }}
          >
            Dawson
          </span>
          <i
            className="absolute top-6 h-8 w-1 -translate-x-1/2 bg-foreground"
            style={{ left: at(d.dawson.total) }}
          />
          {marks.map(({ name, value }) => (
            <div key={name}>
              <i
                className="absolute top-9 h-5 w-0.5 -translate-x-1/2 bg-muted-foreground"
                style={{ left: at(value) }}
              />
              {/* On a phone the label stops at the end of the bar when its mark is close to it. */}
              <span
                className="absolute top-15 w-16 -translate-x-1/2 text-center text-xs leading-tight text-muted-foreground sm:w-auto sm:whitespace-nowrap"
                style={{ left: `min(${at(value)}, calc(100% - 2rem))` }}
              >
                {name} <b className="font-semibold text-foreground">{f1(value)}</b>
              </span>
            </div>
          ))}
        </div>
        <ul className="sr-only">
          {marks.map(({ name, value }) => (
            <li key={name}>
              {name}: {f1(value)}
            </li>
          ))}
        </ul>
        <p className="text-sm leading-6">
          {ordinal(rank.position)} of the {f0(rank.of)} players with 10 or more games in {d.season}
        </p>
      </div>
    </figure>
  );
}

/** Each part's shape fill in the drawing, matching POOL_FILL. */
const SVG_FILL: Record<Pool, string> = {
  off: 'fill-primary',
  mid: 'fill-warning',
  def: 'fill-foreground',
};
const BAR = 64;
const FUNNEL = 104;

type Span = { x: number; w: number };
type Level = { whole: Record<Pool, Span>; slice: Record<Pool, Span> };

/** Lays the three parts across 0 to 100 with a small gap, and centres each part's highlighted slice. */
function layLevel(whole: Record<Pool, number>, slice: Record<Pool, number>): Level {
  const gap = 0.6;
  const room = 100 - gap * 2;
  const total = sum(POOLS.map((k) => whole[k]));
  const level = { whole: {}, slice: {} } as Level;
  let x = 0;
  for (const k of POOLS) {
    const w = (whole[k] / total) * room;
    const inner = (slice[k] / whole[k]) * w;
    level.whole[k] = { x, w };
    level.slice[k] = { x: x + (w - inner) / 2, w: inner };
    x += w + gap;
  }
  return level;
}

function Funnel({ from, to }: { from: Record<Pool, Span>; to: Record<Pool, Span> }) {
  return (
    <svg
      viewBox={`0 0 100 ${FUNNEL}`}
      preserveAspectRatio="none"
      className="block w-full"
      style={{ height: FUNNEL }}
      aria-hidden="true"
    >
      {POOLS.map((k) => (
        <polygon
          key={k}
          className={SVG_FILL[k]}
          opacity={k === 'mid' ? 0.4 : 0.16}
          points={`${from[k].x},0 ${from[k].x + from[k].w},0 ${to[k].x + to[k].w},${FUNNEL} ${to[k].x},${FUNNEL}`}
        />
      ))}
    </svg>
  );
}

function PartBar({ level, full }: { level: Level; full?: boolean }) {
  return (
    <div className="relative" style={{ height: BAR }} aria-hidden="true">
      {POOLS.map((k) => (
        <div key={k}>
          <span
            className={cn('absolute inset-y-0', full ? POOL_FILL[k] : 'bg-muted')}
            style={{ left: `${level.whole[k].x}%`, width: `${level.whole[k].w}%` }}
          />
          {!full && (
            <span
              className={cn('absolute inset-y-0', POOL_FILL[k])}
              style={{ left: `${level.slice[k].x}%`, width: `${level.slice[k].w}%` }}
            />
          )}
        </div>
      ))}
    </div>
  );
}

function PartLabels({ level, text }: { level: Level; text: (k: Pool) => string }) {
  return (
    <div className="relative h-6 text-sm max-[22.4rem]:text-xs" aria-hidden="true">
      {POOLS.map((k) => (
        <span
          key={k}
          className="absolute top-0 truncate font-semibold tabular-nums"
          style={{ left: `${level.whole[k].x}%`, width: `${level.whole[k].w}%` }}
        >
          {text(k)}
        </span>
      ))}
    </div>
  );
}

/** Competition to club to player: each bar's coloured slice opens out into the whole bar under it. */
export function SeasonZoom({ d }: { d: DawsonSeason }) {
  const pot = { off: d.clubs * 100, mid: d.clubs * 100, def: d.clubs * 100 };
  const club = d.adelaide.pav;
  const his = d.dawson.pav;
  const clubTotal = sum(POOLS.map((k) => club[k]));
  const competition = layLevel(pot, club);
  const adelaide = layLevel(club, his);
  const dawson = layLevel(his, his);
  const row = 'grid gap-x-12 gap-y-3 lg:grid-cols-[4fr_8fr]';
  const levels = [
    {
      who: 'The competition',
      total: f0(d.clubs * 300),
      copy: `Every season starts with a fixed pot: 300 PAV for each of the ${d.clubs} clubs, split evenly into attack, midfield and defence.`,
      level: competition,
      text: (k: Pool) => `${POOL_NAME[k]} ${f0(pot[k])}`,
      next: adelaide,
    },
    {
      who: 'Adelaide',
      total: f0(clubTotal),
      copy: 'A better team takes a bigger slice. Each part is shared between the clubs by how well they attacked, won territory and defended.',
      level: adelaide,
      text: (k: Pool) => f1(club[k]),
      next: dawson,
    },
    {
      who: 'Dawson',
      total: f1(d.dawson.total),
      copy: 'Teammates split their club’s slice by their stats. His share of each part adds up to his PAV.',
      level: dawson,
      // Three decimals, so the parts printed add up to the total printed in every season.
      text: (k: Pool) => f3(his[k]),
      next: null,
    },
  ];
  return (
    <ol className="grid">
      {levels.map(({ who, total, copy, level, text, next }, i) => (
        <li key={who} className={row}>
          <div className="grid content-start gap-2 max-lg:pt-2">
            <p className="flex items-baseline justify-between gap-4 lg:block">
              <span className="heading-card">{who}</span>
              <span className="font-display text-3xl leading-none font-black tracking-[-0.04em] lg:mt-1 lg:block lg:text-4xl">
                {total}
                <span className="sr-only"> PAV</span>
              </span>
            </p>
            <p className="max-w-[44ch] text-base leading-6">{copy}</p>
          </div>
          <div>
            <PartLabels level={level} text={text} />
            <PartBar level={level} full={i === levels.length - 1} />
            {next && <Funnel from={level.slice} to={next.whole} />}
            <ul className="sr-only">
              {POOLS.map((k) => (
                <li key={k}>
                  {POOL_NAME[k]}:{' '}
                  {(i === 0 ? f0 : i === 1 ? f1 : f3)((i === 0 ? pot : i === 1 ? club : his)[k])}
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ol>
  );
}

/** One part's score sheet: what he did, what each is worth, and the score it earned. */
export function ScoreSheet({ k, d }: { k: Pool; d: DawsonSeason }) {
  const rows = scoreSheet(k, d);
  const max = Math.max(...rows.map(({ count, weight }) => count * weight));
  const { score, clubScore, pav } = d.dawson;
  return (
    <section
      aria-labelledby={`sheet-${k}`}
      className="ground-white flex flex-col border border-border"
    >
      <h3
        id={`sheet-${k}`}
        className="heading-card flex items-center gap-2 border-b border-foreground p-4"
      >
        <i aria-hidden="true" className={cn('size-4', POOL_FILL[k])} />
        {POOL_NAME[k]}
      </h3>
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sr-only">
          <tr>
            <th scope="col">Stat, count and worth</th>
            <th scope="col">Score</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ stat, count, weight, label }) => {
            const points = count * weight;
            return (
              <tr
                key={stat}
                className={cn(tableStyles.row, points === 0 && 'text-muted-foreground')}
              >
                <th scope="row" className="py-2 pl-4 font-normal">
                  <span className="flex justify-between gap-2">
                    <span className="font-semibold">{stat}</span>
                    <span className="whitespace-nowrap text-muted-foreground tabular-nums">
                      {f0(count)} × {label}
                    </span>
                  </span>
                  <span aria-hidden="true" className="mt-1 block h-2 bg-muted">
                    {/* A stat that takes score away is an outline, not a fill. */}
                    <span
                      className={cn(
                        'block h-full',
                        points < 0 ? 'border-2 border-foreground bg-card' : POOL_FILL[k]
                      )}
                      style={{ width: `${(Math.abs(points) / max) * 100}%` }}
                    />
                  </span>
                </th>
                <td className="w-20 py-2 pr-4 text-right align-bottom font-semibold tabular-nums">
                  {f0(points)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <dl className="mt-auto grid gap-1 border-t border-foreground p-4 text-sm">
        <div className="flex justify-between gap-4">
          <dt>His score</dt>
          <dd className="font-semibold tabular-nums">{f0(score[k])}</dd>
        </div>
        <div className="flex justify-between gap-4">
          <dt>All of Adelaide’s players</dt>
          <dd className="tabular-nums">{f1(clubScore[k])}</dd>
        </div>
        <div className="mt-3 flex items-end justify-between gap-4">
          <dt>
            His PAV
            <span className="block text-muted-foreground tabular-nums">
              {f2(d.adelaide.pav[k])} × {f0(score[k])} ÷ {f1(clubScore[k])}
            </span>
          </dt>
          <dd className="font-display text-3xl leading-none font-black tracking-[-0.04em]">
            {f2(pav[k])}
          </dd>
        </div>
      </dl>
    </section>
  );
}
