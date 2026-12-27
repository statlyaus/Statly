import { JumperImage } from '@/components/ui/PremadeImage';
import { cn } from '@/lib/utils';

import { DAWSON_TRADE, type DawsonSeason, type Pool } from './dawsonExample';
import { f0, f1, f2, f3, f4, POOL_NAME } from './explainerFormat';
import { EXPECTED_SHOWN } from './StintFigures';

type Term = { sign?: string; value: string; name: string; from?: string };

const big = 'font-display font-extrabold tracking-[-0.03em] tabular-nums';

/** How Adelaide was rated in each part, written out as a sum, and the slice of the pot it earned. */
export function ClubRatings({ d }: { d: DawsonSeason }) {
  const a = d.adelaide;
  // Decimals chosen so every printed sum gives its printed answer, for every season.
  const league: Term = {
    sign: '÷',
    value: f4(d.leaguePointsPerInside50),
    name: 'the competition’s',
  };
  const rows: { k: Pool; terms: Term[] }[] = [
    {
      k: 'off',
      terms: [
        {
          value: f4(a.pointsFor / a.inside50sFor),
          name: 'points per inside 50',
          from: `${f0(a.pointsFor)} ÷ ${f0(a.inside50sFor)}`,
        },
        league,
      ],
    },
    {
      k: 'mid',
      terms: [
        { value: f0(a.inside50sFor), name: 'its inside 50s' },
        { sign: '÷', value: f0(a.inside50sAgainst), name: 'its opponents’' },
      ],
    },
    {
      k: 'def',
      terms: [
        {
          sign: '2 −',
          value: f4(a.pointsAgainst / a.inside50sAgainst),
          name: 'points given up per inside 50',
          from: `${f0(a.pointsAgainst)} ÷ ${f0(a.inside50sAgainst)}`,
        },
        league,
      ],
    },
  ];
  return (
    <ul className="grid gap-10 lg:gap-12 print:block print:space-y-10">
      {rows.map(({ k, terms }) => (
        <li
          key={k}
          className="grid break-inside-avoid gap-x-8 gap-y-4 border-t border-border pt-5 lg:grid-cols-[7rem_1fr_auto]"
        >
          <h3 className="heading-card">{POOL_NAME[k]}</h3>
          <p className="flex flex-wrap items-start gap-x-3 gap-y-4 sm:gap-x-5">
            {[...terms, { sign: '=', value: f3(a.rating[k]), name: 'rating' }].map((t) => (
              <span key={t.name} className="flex items-start gap-3 sm:gap-5">
                {t.sign && (
                  <span className={cn(big, 'text-2xl text-muted-foreground sm:text-4xl')}>
                    {t.sign}
                  </span>
                )}
                <span className="grid max-w-36 gap-1 text-sm leading-5 text-muted-foreground">
                  <b className={cn(big, 'text-2xl text-foreground sm:text-4xl')}>{t.value}</b>
                  {t.name}
                  {'from' in t && <span className="tabular-nums">{t.from}</span>}
                </span>
              </span>
            ))}
          </p>
          <p className="text-sm leading-5 text-muted-foreground tabular-nums lg:text-right">
            <b className="block font-display text-5xl leading-none font-black tracking-[-0.05em] text-foreground sm:text-7xl">
              {f1(a.pav[k])}
            </b>
            <span className="mt-2 block">
              PAV, {f0(d.clubs * 100)} × {f4(a.rating[k])} ÷ {f3(a.allRatings[k])}
            </span>
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Adelaide's jumper, filled from the hem up to the chance he is still wearing it. */
function FadingJumper({ chance }: { chance: number }) {
  const jumper = 'block h-auto w-full';
  return (
    <span className="relative block w-14 lg:w-20" aria-hidden="true">
      <JumperImage
        src="/brand/jumpers/adelaide.webp"
        sizes="80px"
        data-illustration=""
        className={cn(jumper, 'opacity-20 grayscale')}
      />
      <span
        className="absolute inset-0"
        style={{ clipPath: `inset(${(1 - chance) * 100}% 0 0 0)` }}
      >
        <JumperImage
          src="/brand/jumpers/adelaide.webp"
          sizes="80px"
          data-illustration=""
          className={jumper}
        />
      </span>
    </span>
  );
}

/**
 * How the 67.0 still expected at the end of 2026 is made, season by season. The decimals are the fewest
 * that make each printed column multiply out to its printed answer.
 */
export function ExpectedWorking() {
  const e = DAWSON_TRADE.expected2026;
  const seasons = [
    ...e.seasons.map((s) => ({
      label: s.label,
      chance: s.stillThere,
      sum: [
        { name: 'Still at Adelaide', value: `${f2(s.stillThere * 100)}%` },
        { name: 'Games', value: `× ${f2(s.games)}` },
        { name: 'PAV a game', value: `× ${f4(s.pavPerGame)}` },
      ],
    })),
    { label: e.later.label, chance: null, sum: [] },
  ];
  return (
    <div className="grid gap-6 print:block">
      <ul className="grid lg:grid-cols-7 lg:gap-x-4 max-lg:print:block">
        {seasons.map(({ label, chance, sum }, i) => (
          <li
            key={label}
            className="grid break-inside-avoid grid-cols-[3.5rem_1fr_auto] items-center gap-x-4 border-t border-border py-4 lg:flex lg:flex-col lg:items-start lg:gap-y-4 lg:border-t-2 lg:border-foreground"
          >
            <h3 className="heading-card max-lg:order-2 max-lg:col-start-2 max-lg:self-end">
              {label}
            </h3>
            {chance !== null && (
              <span className="max-lg:order-1 max-lg:row-span-2">
                <FadingJumper chance={chance} />
              </span>
            )}
            {sum.length > 0 ? (
              <dl className="grid gap-1 text-sm leading-5 tabular-nums max-lg:order-4 max-lg:col-start-2 max-lg:self-start">
                {sum.map(({ name, value }) => (
                  <div key={name} className="flex flex-wrap gap-x-1.5 lg:flex-col">
                    <dt className="order-2 text-muted-foreground lg:text-xs">{name}</dt>
                    <dd className="order-1 font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm leading-5 text-muted-foreground max-lg:order-4 max-lg:col-start-2 max-lg:self-start">
                Nine seasons, less each year
              </p>
            )}
            <p className="font-display text-3xl leading-none font-black tracking-[-0.04em] tabular-nums max-lg:order-3 max-lg:row-span-2 lg:mt-auto">
              <span className="sr-only">Expected PAV: </span>
              {f2(EXPECTED_SHOWN[i] ?? 0)}
            </p>
          </li>
        ))}
      </ul>
      <p className="flex break-inside-avoid items-baseline justify-between gap-4 border-t-4 border-dashed border-primary pt-4">
        <span className="text-base font-semibold">Still expected at the end of 2026</span>
        <b className="font-display text-5xl leading-none font-black tracking-[-0.05em] sm:text-7xl">
          {f2(e.total)}
        </b>
      </p>
    </div>
  );
}
