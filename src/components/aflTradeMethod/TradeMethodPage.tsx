'use client';

import { useState, type ReactNode } from 'react';

import { chipStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { DAWSON_SEASONS, DAWSON_TRADE } from './dawsonExample';
import { f1, f2, f4, POOLS } from './explainerFormat';
import { REFERENCES } from './methodReferences';
import { ClubRatings, ExpectedWorking } from './MethodWorking';
import { ResultFigure } from './ResultFigure';
import { ScoreSheet, SeasonNumber, SeasonShare } from './SeasonFigures';
import { LeadColumns, StintColumns } from './StintFigures';

/*
 * "How Statly values trades" (/afl/trades/method): one page that opens on a finished answer, the 2021
 * Jordan Dawson trade, then shows where each number in it comes from. It replaced an 18-step slide
 * deck (owner, 2026-12-27). Every figure is his real one, exact against hpnPavCore.ts and the
 * value-line method (docs/architecture/afl-trade-value-line-method.md).
 */

const edge = 'mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-10';
const lede = 'max-w-[58ch] text-base leading-7 sm:text-lg sm:leading-8';

/** A superscript source number with a 24px hit area around it. */
function Cite({ n }: { n: number }) {
  return (
    <sup className="ml-0.5 font-display text-[0.6875rem] font-bold">
      <a
        href={`#ref-${n}`}
        aria-label={`Source ${n}`}
        className={`relative text-primary before:absolute before:-inset-x-[9px] before:-inset-y-[5px] before:content-[''] ${focusOutline}`}
      >
        {n}
      </a>
    </sup>
  );
}

function Part({
  id,
  title,
  intro,
  aside,
  className,
  children,
}: {
  id: string;
  title: string;
  intro: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn('py-12 sm:py-16', className)}>
      <div className={cn(edge, 'grid gap-8 sm:gap-12')}>
        <div className="flex flex-wrap items-end justify-between gap-x-12 gap-y-6">
          <div className="grid gap-3">
            <h2 id={id} className="heading-section">
              {title}
            </h2>
            <div className={cn(lede, 'grid gap-4')}>{intro}</div>
          </div>
          {aside}
        </div>
        {children}
      </div>
    </section>
  );
}

/** The day the page's numbers were last compared with the live trade page. */
const METHOD_CHECKED_ON = '27 December 2026';

const RULES: readonly ReactNode[] = [
  'A player counts only for his first stint at the club that traded for him. What he does after leaving, or on a second stint, is left out.',
  'An unused pick is worth what its draft slot has usually been worth. Once used, it is worth what the player taken gives the club that drafted him.',
  <>
    A pick spent matching an academy or father-son bid owns a share of that player. If it covered
    600 of the 1,000 draft points the bid needed, it owns 60 per cent.
    <Cite n={5} />
  </>,
  'A pick that is traded on still counts in this trade. What the club got for it counts in the later trade.',
  'What one side gains the other loses, so a trade’s results always add to zero.',
  'A value marked * is not in yet, usually a pick not yet traced through the draft. Totals leave it out.',
];

const LIMITS: readonly ReactNode[] = [
  <>
    Shutdown defenders can be underrated. HPN’s own example is Darren Glass.
    <Cite n={1} />
  </>,
  'Value is harder to earn in a weak team than in a strong one.',
  'A small gap between two players can go either way.',
  'Only the stats in the formula count. Pressure acts and leadership are not in it.',
  'These are Statly’s numbers. The AFL and its clubs have not endorsed them.',
];

function PlainList({ title, items }: { title: string; items: readonly ReactNode[] }) {
  return (
    <div>
      <h3 className="heading-card border-b-2 border-foreground pb-3">{title}</h3>
      <ul>
        {items.map((item, i) => (
          <li key={i} className="border-b border-border py-4 text-base leading-6">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function TradeMethodPage() {
  const [season, setSeason] = useState(2025);
  const d = DAWSON_SEASONS.find((s) => s.season === season) ?? DAWSON_SEASONS[0]!;
  const expected = DAWSON_TRADE.expected2026;
  const o = DAWSON_TRADE.pickOutcome;

  return (
    <div className="font-sans">
      <section className="ground-cobalt py-10 sm:py-16">
        <div className={cn(edge, 'grid gap-8 sm:gap-12')}>
          <header className="grid gap-4">
            <h1 className="heading-hub">How Statly values trades</h1>
            <p className={lede}>
              Statly adds up what each club got from a trade and compares the totals. The unit is
              PAV (Player Approximate Value), one number for what a player gives his club.
            </p>
          </header>
          <ResultFigure />
        </div>
      </section>

      <Part
        id="seasons-add-up"
        className="ground-white"
        title="Dawson’s seasons at Adelaide"
        intro={
          <p>
            He is still at Adelaide, so his value has two parts: what he has produced there, and
            what he is expected to add before he leaves. Later seasons add less because the chance
            he is still there falls.
          </p>
        }
      >
        <StintColumns />
      </Part>

      <Part
        id="lead"
        className="ground-stone"
        title="How the lead moved"
        intro={
          <p>
            Sydney’s side is the pick. Sydney traded it on, but it still counts here. It was
            projected as pick {o.projectedSlot}, and Hawthorn used it at {o.selection} on {o.player}
            , so his seasons there now count for Sydney’s side.
            <Cite n={4} />
          </p>
        }
      >
        <LeadColumns />
      </Part>

      <Part
        id="one-season"
        className="ground-ink"
        title="A season in PAV"
        intro={<p>PAV sums up a whole season, so a defender and a forward can be compared.</p>}
        aside={
          <div className="grid gap-2 max-sm:w-full" role="group" aria-label="Dawson’s season">
            <span className="font-display text-sm font-semibold">Pick a Dawson season</span>
            <div className="grid auto-cols-fr grid-flow-col gap-2">
              {DAWSON_SEASONS.map(({ season: y }) => (
                <button
                  key={y}
                  type="button"
                  aria-pressed={season === y}
                  onClick={() => setSeason(y)}
                  className={chipStyles({
                    picked: season === y,
                    tone: 'ink',
                    onGround: true,
                    className: 'justify-center max-sm:px-0',
                  })}
                >
                  {y}
                </button>
              ))}
            </div>
          </div>
        }
      >
        <SeasonNumber d={d} />
      </Part>

      <Part
        id="where-from"
        className="ground-white"
        title={`Where the ${f1(d.dawson.total)} comes from`}
        intro={
          <p>
            PAV rates the club first, then shares the club’s PAV between its players.
            <Cite n={1} />
          </p>
        }
      >
        <SeasonShare d={d} />
      </Part>

      <Part
        id="stats-that-count"
        className="ground-stone"
        title="The stats that count"
        intro={
          <p>
            Every stat is worth a set amount. A player’s share of his club’s value is his share of
            its total score.
            <Cite n={2} />
          </p>
        }
      >
        <div className="grid gap-4 lg:grid-cols-3">
          {POOLS.map((k) => (
            <ScoreSheet key={k} k={k} d={d} />
          ))}
        </div>
      </Part>

      <section aria-labelledby="rules" className="ground-white py-12 sm:py-16">
        <div className={cn(edge, 'grid gap-8')}>
          <h2 id="rules" className="heading-section">
            Rules and limits
          </h2>
          <div className="grid gap-x-12 gap-y-10 lg:grid-cols-2">
            <PlainList title="What counts" items={RULES} />
            <PlainList title="What PAV misses" items={LIMITS} />
          </div>
        </div>
      </section>

      <Part
        id="working"
        className="ground-stone"
        title="The full working"
        intro={
          <p>
            Statistics to the end of 2026 from AFL Tables.
            <Cite n={2} /> The results matched the published trade on {METHOD_CHECKED_ON}.
          </p>
        }
      >
        <div className="grid gap-4">
          <h3 className="heading-card">Adelaide’s slice in {d.season}</h3>
          <p className="max-w-[68ch] leading-6">
            A rating of 1.000 matches the competition. A club’s slice of each part is its rating as
            a share of all {d.clubs} clubs’ ratings added together.
          </p>
          <ClubRatings d={d} />
        </div>
        <div className="grid gap-4">
          <h3 className="heading-card">Dawson’s expected {f1(expected.total)}</h3>
          <p className="max-w-[68ch] leading-6">
            A typical traded player at his career stage would expect {f2(expected.typical.games)}{' '}
            games in 2027 at {f4(expected.typical.pavPerGame)} PAV a game. Dawson’s own record adds{' '}
            {f2(expected.hisEdge.games)} games and {f4(expected.hisEdge.pavPerGame)} PAV a game.
            Each season is the three columns multiplied together.
          </p>
          <ExpectedWorking />
        </div>
      </Part>

      <section
        aria-labelledby="sources"
        className="ground-white border-t border-border py-12 sm:py-16"
      >
        <div className={cn(edge, 'grid gap-x-12 gap-y-8 lg:grid-cols-[5fr_7fr]')}>
          <div className="grid content-start gap-4">
            <h2 id="sources" className="heading-section">
              From Moneyball to the AFL
            </h2>
            <p className="max-w-[52ch] leading-7">
              Bill James, the baseball writer whose thinking Moneyball made famous,
              <Cite n={6} /> put one number on a player’s season in 1982. Pro-Football-Reference
              built an NFL version in 2008. HPN, a group of independent footy analysts, published
              the AFL one in 2017 and named it after Fremantle’s Matthew Pavlich.
              <Cite n={1} />
            </p>
          </div>
          <ol className="text-sm leading-6" aria-label="Sources">
            {REFERENCES.map((r) => (
              <li
                key={r.n}
                id={`ref-${r.n}`}
                className="flex scroll-mt-32 gap-3 border-t border-border py-3"
              >
                <span className="font-display font-bold text-primary">{r.n}</span>
                <span className="min-w-0">
                  {r.text}
                  {r.href && (
                    <>
                      {' '}
                      <a
                        className={`break-words underline underline-offset-2 ${focusOutline}`}
                        href={r.href}
                      >
                        {r.href.replace(/^https:\/\/(www\.)?/u, '')}
                      </a>
                    </>
                  )}
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
