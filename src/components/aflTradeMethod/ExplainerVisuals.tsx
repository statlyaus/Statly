import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import type { DawsonSeason, Pool } from './dawsonExample';
import {
  f0,
  f1,
  f2,
  f3,
  f4,
  ordinal,
  pct,
  POOL_FILL,
  POOL_NAME,
  POOLS,
  round,
  roundParts,
} from './explainerFormat';
import type { Step } from './explainerSteps';

import { IntroUse, IntroWhat, IntroWhy, Meet } from './ExplainerIntroVisuals';
import {
  ExpectedView,
  FinalView,
  Ledger,
  Misses,
  PicksView,
  Scale,
  Stint,
  Tally,
  ValueLine,
} from './ExplainerOutcomeVisuals';

/** The right-hand panel of each step. */
export function StepVisual({ step, season }: { step: Step; season: DawsonSeason }) {
  switch (step.id) {
    case 'what':
      return <IntroWhat />;
    case 'why':
      return <IntroWhy />;
    case 'use':
      return <IntroUse />;
    case 'meet':
      return <Meet />;
    case 'pot':
      return <PotView d={season} />;
    case 'season':
      return <SeasonView d={season} />;
    case 'stint':
      return <Stint />;
    case 'line':
      return <ValueLine />;
    case 'expected':
      return <ExpectedView />;
    case 'picks':
      return <PicksView />;
    case 'final':
      return <FinalView />;
    case 'misses':
      return <Misses />;
    default:
      break;
  }
  if (step.stage === 'club' && step.pool) return <ClubPool k={step.pool} d={season} />;
  if (step.stage === 'player' && step.pool) return <PlayerPool k={step.pool} d={season} />;
  return null;
}

/* ---------- The idea ---------- */

function PotView({ d }: { d: DawsonSeason }) {
  return (
    <div className="grid gap-5">
      {POOLS.map((k) => (
        <div key={k} className="grid gap-2">
          <div className="flex justify-between text-[0.875rem]">
            <b className="font-display font-semibold">{POOL_NAME[k]}</b>
            <span>
              {d.clubs} × 100 = {f0(d.clubs * 100)}
            </span>
          </div>
          <div
            className="grid gap-[3px]"
            style={{ gridTemplateColumns: `repeat(${d.clubs}, 1fr)` }}
          >
            {Array.from({ length: d.clubs }, (_, i) => (
              <i
                key={i}
                className={`h-6 ${POOL_FILL[k]} ${i === 0 ? `outline-3 outline-offset-1 ${k === 'off' ? 'outline-foreground' : 'outline-primary'}` : 'opacity-20'}`}
              />
            ))}
          </div>
        </div>
      ))}
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t border-muted pt-4">
        <span className="font-display text-[2.75rem] font-bold leading-none tracking-[-0.03em]">
          {f0(d.clubs * 300)}
        </span>
        <span className="max-w-[40ch] text-[0.9375rem]">
          PAV in the {d.season} pot. The blocks show how big each part is, not who gets what. The
          outlined block is Adelaide; its real share comes next.
        </span>
      </div>
    </div>
  );
}

/* ---------- Adelaide's share ---------- */

function ClubPool({ k, d }: { k: Pool; d: DawsonSeason }) {
  const a = d.adelaide;
  // Decimals chosen so every printed sum gives its printed answer, for every season.
  const L = f4(d.leaguePointsPerInside50);
  const forPer50 = f4(a.pointsFor / a.inside50sFor);
  const againstPer50 = f4(a.pointsAgainst / a.inside50sAgainst);
  const lines: [string, string][] =
    k === 'off'
      ? [
          ['Points Adelaide scored', f0(a.pointsFor)],
          ['Its inside 50s', f0(a.inside50sFor)],
          ['Its points per inside 50', forPer50],
          ['Competition points per inside 50 (all points ÷ all inside 50s)', L],
          ['Rating', `${forPer50} ÷ ${L} = ${f3(a.rating.off)}`],
        ]
      : k === 'mid'
        ? [
            ["Adelaide's inside 50s", f0(a.inside50sFor)],
            ["Opponents' inside 50s", f0(a.inside50sAgainst)],
            ['Rating', `${f0(a.inside50sFor)} ÷ ${f0(a.inside50sAgainst)} = ${f3(a.rating.mid)}`],
          ]
        : [
            ['Points opponents scored', f0(a.pointsAgainst)],
            ["Opponents' inside 50s", f0(a.inside50sAgainst)],
            ['Their points per inside 50', againstPer50],
            ['Competition points per inside 50', L],
            [
              'Rating: 2 − (theirs ÷ competition)',
              `2 − ${againstPer50} ÷ ${L} = ${f3(a.rating.def)}`,
            ],
          ];
  const done = POOLS.slice(0, POOLS.indexOf(k) + 1);
  return (
    <div className="grid gap-4">
      <Ledger lines={lines} />
      <Scale value={a.rating[k]} fill={POOL_FILL[k]} />
      <div className="ground-tint flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-[0.9375rem]">
        <span>
          Its share: {f0(d.clubs * 100)} × rating {f4(a.rating[k])} ÷ all {d.clubs} ratings{' '}
          {f3(a.allRatings[k])}
        </span>
        <strong className="font-display text-[1.75rem] font-bold leading-none">
          {f1(a.pav[k])}
        </strong>
      </div>
      <Tally
        label={`Adelaide's value in ${d.season}`}
        items={POOLS.map((p) => ({ k: p, value: done.includes(p) ? f1(a.pav[p]) : null }))}
        // The total is the sum of the three shown parts, so the chips add up.
        total={k === 'def' ? f1(POOLS.reduce((sum, p) => sum + round(a.pav[p], 1), 0)) : null}
      />
    </div>
  );
}

/* ---------- Dawson's share ---------- */

type Row = { stat: string; count: number; weight: number; label: string };

function sheet(k: Pool, d: DawsonSeason): Row[] {
  const s = d.dawson.stats;
  const fd = s.freeKicksFor - s.freeKicksAgainst;
  if (k === 'off')
    return [
      { stat: 'Points scored', count: s.totalPoints, weight: 1, label: '1' },
      { stat: 'Hitouts', count: s.hitOuts, weight: 0.25, label: '¼' },
      { stat: 'Goal assists', count: s.goalAssists, weight: 3, label: '3' },
      { stat: 'Inside 50s', count: s.inside50s, weight: 1, label: '1' },
      { stat: 'Marks inside 50', count: s.marksInside50, weight: 1, label: '1' },
      { stat: 'Free kick difference', count: fd, weight: 1, label: '1' },
    ];
  if (k === 'mid')
    return [
      { stat: 'Inside 50s', count: s.inside50s, weight: 15, label: '15' },
      { stat: 'Clearances', count: s.clearances, weight: 20, label: '20' },
      { stat: 'Tackles', count: s.tackles, weight: 3, label: '3' },
      { stat: 'Hitouts', count: s.hitOuts, weight: 1.5, label: '1.5' },
      { stat: 'Free kick difference', count: fd, weight: 1, label: '1' },
    ];
  return [
    { stat: 'Rebound 50s', count: s.rebound50s, weight: 20, label: '20' },
    { stat: 'One-percenters', count: s.onePercenters, weight: 12, label: '12' },
    { stat: 'Marks', count: s.marks, weight: 1, label: '1' },
    { stat: 'Marks inside 50', count: s.marksInside50, weight: -4, label: '−4' },
    { stat: 'Free kick difference', count: fd, weight: 2, label: '2' },
    { stat: 'Hitouts', count: s.hitOuts, weight: -2 / 3, label: '−⅔' },
  ];
}

function PlayerPool({ k, d }: { k: Pool; d: DawsonSeason }) {
  const w = d.dawson;
  const name = POOL_NAME[k].toLowerCase();
  const share = w.score[k] / w.clubScore[k];
  const done = POOLS.slice(0, POOLS.indexOf(k) + 1);
  return (
    <div className="grid gap-3">
      <div className="overflow-x-auto">
        <table className={cn(tableStyles.compactTable, 'text-[0.8125rem]')}>
          <thead>
            <tr className={tableStyles.headRow}>
              <th scope="col" className={tableStyles.compactTh}>
                Stat
              </th>
              <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number)}>
                He had
              </th>
              <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number)}>
                Worth each
              </th>
              <th scope="col" className={cn(tableStyles.compactTh, tableStyles.number)}>
                Score
              </th>
            </tr>
          </thead>
          <tbody>
            {sheet(k, d).map((row) => (
              <tr
                key={row.stat}
                className={cn(tableStyles.row, row.count === 0 && 'text-muted-foreground')}
              >
                <td className={tableStyles.compactTd}>{row.stat}</td>
                <td className={cn(tableStyles.compactTd, tableStyles.number)}>{f0(row.count)}</td>
                <td className={cn(tableStyles.compactTd, tableStyles.number)}>× {row.label}</td>
                <td className={cn(tableStyles.compactTd, tableStyles.number)}>
                  {f1(row.count * row.weight)}
                </td>
              </tr>
            ))}
            <tr className={cn(tableStyles.row, 'border-t-2 border-t-foreground font-semibold')}>
              <td className={tableStyles.compactTd}>His score</td>
              <td className={tableStyles.compactTd} />
              <td className={tableStyles.compactTd} />
              <td className={cn(tableStyles.compactTd, tableStyles.number)}>{f1(w.score[k])}</td>
            </tr>
            <tr className={tableStyles.row}>
              <td className={tableStyles.compactTd}>
                Every Adelaide player&apos;s score added together
              </td>
              <td className={tableStyles.compactTd} />
              <td className={tableStyles.compactTd} />
              <td className={cn(tableStyles.compactTd, tableStyles.number)}>
                {f1(w.clubScore[k])}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="relative h-3 bg-muted" aria-hidden="true">
        <span
          className={`absolute inset-y-0 left-0 ${POOL_FILL[k]}`}
          style={{ width: `${Math.max(0, Math.min(100, share * 100))}%` }}
        />
      </div>
      <div className="ground-tint flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3 text-[0.9375rem]">
        <span>
          His share ({pct(share)}): Adelaide&apos;s {name} value {f2(d.adelaide.pav[k])} ×{' '}
          {f1(w.score[k])} ÷ {f1(w.clubScore[k])}
        </span>
        <strong className="font-display text-[1.75rem] font-bold leading-none">
          {f2(w.pav[k])}
        </strong>
      </div>
      <Tally
        label="His value so far"
        items={POOLS.map((q) => ({ k: q, value: done.includes(q) ? f2(w.pav[q]) : null }))}
        total={null}
      />
    </div>
  );
}

/* ---------- His season ---------- */

function SeasonView({ d }: { d: DawsonSeason }) {
  const parts = roundParts(d.dawson.pav, d.dawson.total);
  const r = d.rank;
  const scale = (v: number) => `${Math.max(0, Math.min(100, (v / (r.top * 1.12)) * 100))}%`;
  const marks: [string, number][] = [
    ['Middle player', r.median],
    ['Top 10% starts', r.tenth],
    ['Highest', r.top],
  ];
  return (
    <div className="grid gap-4">
      <div className="grid gap-3">
        <div className="ground-ink grid gap-3 p-6">
          <span className="font-display text-[0.8125rem] font-semibold text-primary">
            His PAV for {d.season}
          </span>
          <div className="font-display text-[6rem] font-extrabold leading-[0.85] tracking-[-0.05em]">
            {f2(d.dawson.total)}
          </div>
          <p className="text-[0.9375rem] text-muted-foreground">
            {f2(parts.off)} attack + {f2(parts.mid)} midfield + {f2(parts.def)} defence
          </p>
          <p className="text-[0.8125rem] text-muted-foreground">
            Each part is rounded so the three add up to his total.
          </p>
        </div>
        <div className="flex h-8 border-2 border-foreground" aria-hidden="true">
          {POOLS.filter((k) => parts[k] > 0).map((k) => (
            <span
              key={k}
              className={`${POOL_FILL[k]} border-r-2 border-card last:border-r-0`}
              style={{ flexGrow: parts[k] }}
            />
          ))}
        </div>
        <Tally
          label={`His ${d.season} PAV by part`}
          items={POOLS.map((k) => ({ k, value: f2(parts[k]) }))}
          total={null}
        />
      </div>
      <div className="grid gap-2">
        <p className="text-[0.9375rem]">
          <b>
            {ordinal(r.position)} of {f0(r.of)}
          </b>{' '}
          players with 10 or more games in {d.season}.
        </p>
        <div className="relative h-16" aria-hidden="true">
          <div className="absolute inset-x-0 top-6 h-2 bg-muted" />
          {marks.map(([name, v]) => (
            <div
              key={name}
              className="absolute top-3 grid -translate-x-1/2 justify-items-center"
              style={{ left: scale(v) }}
            >
              <i className="h-8 w-0.5 bg-muted-foreground" />
              <span className="whitespace-nowrap text-[0.6875rem] text-muted-foreground">
                {name} {f1(v)}
              </span>
            </div>
          ))}
          <div
            className="absolute top-3 h-8 w-3 -translate-x-1/2 border-2 border-foreground bg-primary"
            style={{ left: scale(d.dawson.total) }}
          />
        </div>
      </div>
    </div>
  );
}
