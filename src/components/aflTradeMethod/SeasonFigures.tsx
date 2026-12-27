import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import type { DawsonSeason, Pool } from './dawsonExample';
import { f0, f1, f2, f3, ordinal, POOL_NAME, POOLS, sum } from './explainerFormat';
import { scoreSheet } from './scoreSheet';

const TOTAL = 'font-display text-3xl leading-none font-black tracking-[-0.04em]';

/** His season total, beside the season's best, its top 10 per cent and its middle player. */
export function SeasonNumber({ d }: { d: DawsonSeason }) {
  const { rank } = d;
  // The highest season on the page is 30.3, so every season is drawn on one scale.
  const top = 31;
  const bars = [
    { name: 'Best in the league', value: rank.top },
    { name: 'Dawson', value: d.dawson.total },
    { name: 'Top 10% starts at', value: rank.tenth },
    { name: 'Middle player', value: rank.median },
  ];
  return (
    <figure
      className="grid items-center gap-x-12 gap-y-8 lg:grid-cols-[4fr_8fr]"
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
          PAV from {d.games} games in {d.season}, {ordinal(rank.position)} of the {f0(rank.of)}{' '}
          players with 10 or more games
        </p>
      </div>
      <ul className="grid gap-4">
        {bars.map(({ name, value }) => {
          // Sun, not cobalt: this chart is on ink, where sun marks the one that matters.
          const his = name === 'Dawson';
          return (
            <li
              key={name}
              className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[10rem_1fr]"
            >
              <span className={cn('text-base', his && 'font-bold')}>{name}</span>
              <span className="flex items-center gap-3 max-sm:contents">
                <span
                  aria-hidden="true"
                  className={cn(
                    'h-8 max-sm:order-last max-sm:col-span-2',
                    his ? 'bg-warning' : 'bg-foreground/30'
                  )}
                  style={{ width: `${(value / top) * 88}%` }}
                />
                <b className="font-display text-lg tabular-nums">{f1(value)}</b>
              </span>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}

/** What an average club earns in each part: the pot is 100 PAV a club. */
const AVERAGE = 100;

function StepHead({ title, copy }: { title: string; copy: string }) {
  return (
    <div className="border-t-2 border-foreground pt-4">
      <h3 className="heading-card">{title}</h3>
      <p className="mt-2 max-w-[44ch] text-base leading-6">{copy}</p>
    </div>
  );
}

/** The club's PAV against an average club, then the share of it his stats earned. */
export function SeasonShare({ d }: { d: DawsonSeason }) {
  const top = 125;
  const row = 'grid grid-cols-[5rem_1fr_4rem] items-center gap-x-3 sm:gap-x-4';
  const value = 'text-right font-display text-lg font-bold tabular-nums';
  return (
    <ol className="grid gap-x-16 gap-y-12 lg:grid-cols-2 max-lg:print:block max-lg:print:space-y-12">
      <li className="grid break-inside-avoid content-start gap-6">
        <StepHead
          title="Rate the club"
          copy="An average club earns 100 PAV in each part of the game. A better one earns more, and the rest earn less."
        />
        <div className="relative pt-7">
          <div className={cn(row, 'pointer-events-none absolute inset-0')} aria-hidden="true">
            <div className="relative col-start-2 h-full">
              <span
                className="absolute top-0 -translate-x-1/2 text-sm whitespace-nowrap text-muted-foreground"
                style={{ left: `${(AVERAGE / top) * 100}%` }}
              >
                Average club 100
              </span>
              <i
                className="absolute top-6 bottom-0 z-10 border-l-2 border-foreground"
                style={{ left: `${(AVERAGE / top) * 100}%` }}
              />
            </div>
          </div>
          <ul className="grid gap-4" aria-label={`Adelaide’s PAV in ${d.season}`}>
            {POOLS.map((k) => (
              <li key={k} className={row}>
                <span className="text-base">{POOL_NAME[k]}</span>
                <span
                  aria-hidden="true"
                  className="h-10 bg-foreground/20"
                  style={{ width: `${(d.adelaide.pav[k] / top) * 100}%` }}
                />
                <span className={value}>{f1(d.adelaide.pav[k])}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="flex items-baseline justify-between gap-4 border-t border-foreground pt-3">
          <span className="font-semibold">Adelaide’s PAV</span>
          <span className={TOTAL}>{f0(sum(POOLS.map((k) => d.adelaide.pav[k])))}</span>
        </p>
      </li>
      <li className="grid break-inside-avoid content-start gap-6">
        <StepHead
          title="Share it between the players"
          copy="Each player takes the share his stats earned. Dawson’s is in blue."
        />
        <ul className="grid gap-4 lg:pt-7" aria-label={`Dawson’s PAV in ${d.season}`}>
          {POOLS.map((k) => {
            const share = (d.dawson.pav[k] / d.adelaide.pav[k]) * 100;
            return (
              <li key={k} className={row}>
                <span className="text-base">{POOL_NAME[k]}</span>
                <span className="block h-10 bg-foreground/10">
                  <span
                    aria-hidden="true"
                    className="block h-full bg-primary"
                    style={{ width: `${share}%` }}
                  />
                </span>
                {/* Three decimals, so the parts printed add up to the total printed in every season. */}
                <span className={value}>{f3(d.dawson.pav[k])}</span>
              </li>
            );
          })}
        </ul>
        <p className="flex items-baseline justify-between gap-4 border-t border-foreground pt-3">
          <span className="font-semibold">Dawson’s PAV</span>
          <span className={TOTAL}>{f1(d.dawson.total)}</span>
        </p>
      </li>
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
      className="ground-white flex break-inside-avoid flex-col border border-border"
    >
      <h3 id={`sheet-${k}`} className="heading-card border-b border-foreground p-4">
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
                        points < 0 ? 'border-2 border-primary bg-card' : 'bg-primary'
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
