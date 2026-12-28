'use client';

import { useState, type ReactNode } from 'react';

import { chipStyles, focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import { DAWSON_SEASONS, DAWSON_TRADE } from './dawsonExample';
import { f1, f2, f4, POOLS } from './explainerFormat';
import { REFERENCES } from './methodReferences';
import { LeadLines } from './LeadFigure';
import { ClubRatings, ExpectedWorking } from './MethodWorking';
import { ResultFigure } from './ResultFigure';
import {
  AddsToZero,
  BidShare,
  FirstStint,
  NotInYet,
  PickBecomesPlayer,
  TradedOn,
} from './RuleFigures';
import { ScoreSheet, SeasonNumber, SeasonShare } from './SeasonFigures';
import { StintColumns } from './StintFigures';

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
        className={`relative text-primary in-[.ground-cobalt]:text-foreground before:absolute before:-inset-x-[9px] before:-inset-y-[5px] before:content-[''] ${focusOutline}`}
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
  intro?: ReactNode;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className={cn('py-12 sm:py-16 print:py-5', className)}>
      <div className={cn(edge, 'grid gap-8 sm:gap-12 print:block print:space-y-8')}>
        <div className="flex break-inside-avoid break-after-avoid flex-wrap items-end justify-between gap-x-12 gap-y-6">
          <div className="grid gap-3">
            <h2 id={id} className="heading-section">
              {title}
            </h2>
            {intro && <div className={cn(lede, 'grid gap-4')}>{intro}</div>}
          </div>
          {aside}
        </div>
        {children}
      </div>
    </section>
  );
}

// How solid the fade is, in per cent, at each point down it. Eased at both ends, so neither edge shows
// as a line. A mask reads only how solid a colour is, so any colour will do.
const FADE_OUT = `linear-gradient(${[
  [100, 0],
  [90, 20],
  [72, 35],
  [50, 50],
  [28, 65],
  [10, 80],
  [0, 100],
]
  .map(([solid, at]) => `color-mix(in srgb, currentColor ${solid}%, transparent) ${at}%`)
  .join(', ')})`;

/**
 * One ground fading into the next. It lies over the empty padding of the sections either side, so the
 * fade is long and gentle without making the page longer. Sections that share a ground need none.
 */
function Fade({ from, to }: { from: string; to: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn('pointer-events-none relative -my-12 sm:-my-16 print:hidden', to)}
    >
      <div className={cn('h-52 sm:h-76', from)} style={{ maskImage: FADE_OUT }} />
    </div>
  );
}

/** The day the page's numbers were last compared with the live trade page. */
const METHOD_CHECKED_ON = '27 December 2026';

const RULES: readonly { title: string; picture: ReactNode; text: ReactNode }[] = [
  {
    title: 'First stint only',
    picture: <FirstStint />,
    text: 'A player counts from the trade until he leaves the club that traded for him. A second stint there is left out.',
  },
  {
    title: 'Picks become players',
    picture: <PickBecomesPlayer />,
    text: 'Before the draft, a pick is worth what its slot has usually been worth, less the chance it is never used. With no draft order out yet, that is averaged with the rest of its round. Once used, it is worth what the player taken gives the club that drafted him.',
  },
  {
    title: 'Part of a bid, part of the player',
    picture: <BidShare />,
    text: (
      <>
        A pick spent matching an academy or father-son bid owns a share of that player. If it
        covered 600 of the 1,000 draft points the bid needed, it owns 60 per cent.
        <Cite n={5} />
      </>
    ),
  },
  {
    title: 'Traded-on picks still count',
    picture: <TradedOn />,
    text: 'A pick counts in this trade even if the club trades it on. What the club got for it counts in the later trade.',
  },
  {
    title: 'Every trade adds to zero',
    picture: <AddsToZero />,
    text: 'What one side gains, the other loses.',
  },
  {
    title: 'Some values are not in yet',
    picture: <NotInYet />,
    text: 'A star marks a value still to come, usually a pick not yet traced through the draft. Totals leave it out.',
  },
];

const MISSES: readonly { title: string; text: ReactNode }[] = [
  {
    title: 'Shutdown defenders',
    text: (
      <>
        They can be underrated. HPN’s own example is Darren Glass.
        <Cite n={1} />
      </>
    ),
  },
  { title: 'Weak teams', text: 'Value is harder to earn in a weak team than in a strong one.' },
  { title: 'Close calls', text: 'A small gap between two players can go either way.' },
  {
    title: 'Pressure and leadership',
    text: 'Only the stats in the formula count, and these are not in it.',
  },
];

/** How the idea of one number for a season reached the AFL. */
const HISTORY: readonly { year: number; title: string; text: ReactNode }[] = [
  {
    year: 1982,
    title: 'Baseball',
    text: 'Bill James puts one number on a player’s season.',
  },
  {
    year: 2003,
    title: 'Moneyball',
    text: (
      <>
        Michael Lewis’s book makes his thinking famous.
        <Cite n={6} />
      </>
    ),
  },
  { year: 2008, title: 'NFL', text: 'Pro-Football-Reference builds one for American football.' },
  {
    year: 2017,
    title: 'AFL',
    text: (
      <>
        HPN, a group of independent footy analysts, publishes PAV and names it after Fremantle’s
        Matthew Pavlich.
        <Cite n={1} />
      </>
    ),
  },
];

export function TradeMethodPage() {
  const [season, setSeason] = useState(2025);
  const d = DAWSON_SEASONS.find((s) => s.season === season) ?? DAWSON_SEASONS[0]!;
  const expected = DAWSON_TRADE.expected2026;
  const o = DAWSON_TRADE.pickOutcome;

  // Bars are backgrounds, which browsers leave out of a print unless told otherwise.
  return (
    <div className="font-sans print:[print-color-adjust:exact]">
      <section className="ground-cobalt py-10 sm:py-16 print:py-5">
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

      <Fade from="ground-cobalt" to="ground-white" />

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
        className="ground-white"
        title="How the lead moved"
        intro={
          <p>
            Sydney’s side is the pick. Sydney traded it on, but it still counts here. Projected at{' '}
            {o.projectedSlot}, it slipped to {o.selection}, where {o.club} took {o.player}. His
            seasons there now count for Sydney’s side.
            <Cite n={4} />
          </p>
        }
      >
        <LeadLines />
      </Part>

      <Fade from="ground-white" to="ground-ink" />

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

      <Fade from="ground-ink" to="ground-white" />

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
        className="ground-white"
        title="The stats that count"
        intro={
          <p>
            Every stat is worth a set amount. A player’s share of his club’s value is his share of
            its total score.
            <Cite n={2} />
          </p>
        }
      >
        <div className="grid gap-4 lg:grid-cols-3 max-lg:print:block max-lg:print:space-y-4">
          {POOLS.map((k) => (
            <ScoreSheet key={k} k={k} d={d} />
          ))}
        </div>
      </Part>

      <Fade from="ground-white" to="ground-cobalt" />

      <Part id="rules" className="ground-cobalt break-inside-avoid" title="What counts">
        <ul className="grid gap-x-12 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 print:gap-y-8">
          {RULES.map(({ title, picture, text }) => (
            <li key={title} className="grid content-start gap-4">
              {picture}
              <h3 className="heading-card">{title}</h3>
              <p className="max-w-[44ch] text-base leading-6">{text}</p>
            </li>
          ))}
        </ul>
      </Part>

      <section
        aria-labelledby="misses"
        className="ground-cobalt break-inside-avoid py-12 sm:py-16 print:py-5"
      >
        <div className={cn(edge, 'grid gap-8 lg:grid-cols-[5fr_7fr] lg:gap-12')}>
          <h2 id="misses" className="heading-section">
            What PAV misses
          </h2>
          <ul className="border-b-2 border-foreground">
            {MISSES.map(({ title, text }) => (
              <li
                key={title}
                className="grid gap-x-8 gap-y-2 border-t-2 border-foreground py-6 sm:grid-cols-2"
              >
                <h3 className="heading-card">{title}</h3>
                <p className="text-base leading-6">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Fade from="ground-cobalt" to="ground-ink" />

      <Part
        id="working"
        className="ground-ink"
        title={`Adelaide’s slice in ${d.season}`}
        intro={
          <p>
            A rating of 1.000 matches the competition. A club’s slice of each part is its rating as
            a share of all {d.clubs} clubs’ ratings added together.
            <Cite n={2} />
          </p>
        }
      >
        <ClubRatings d={d} />
      </Part>

      <Fade from="ground-ink" to="ground-white" />

      <Part
        id="expected"
        className="ground-white"
        title={`Dawson’s expected ${f1(expected.total)}`}
        intro={
          <p>
            A typical traded player at his career stage would expect {f2(expected.typical.games)}{' '}
            games in 2027 at {f4(expected.typical.pavPerGame)} PAV a game. Dawson’s own record adds{' '}
            {f2(expected.hisEdge.games)} games and {f4(expected.hisEdge.pavPerGame)} PAV a game.
            Each jumper is filled to the chance he is still at Adelaide.
          </p>
        }
      >
        <ExpectedWorking />
      </Part>

      <Part
        id="history"
        className="ground-white"
        title="From Moneyball to the AFL"
        intro={<p>PAV is the footy version of an idea from baseball.</p>}
      >
        <ol className="grid gap-x-8 lg:grid-cols-4 max-lg:print:block">
          {HISTORY.map(({ year, title, text }) => (
            <li
              key={year}
              className="grid break-inside-avoid grid-cols-[7.5rem_1fr] gap-x-4 border-t-4 border-foreground pt-4 pb-8 lg:grid-cols-1 lg:content-start lg:gap-y-3 lg:pb-0"
            >
              <span className="font-display text-5xl leading-none font-black tracking-[-0.05em] text-primary lg:text-7xl">
                {year}
              </span>
              <div>
                <h3 className="heading-card">{title}</h3>
                <p className="mt-1 text-base leading-6">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </Part>

      <section aria-labelledby="sources" className="ground-white py-12 sm:py-16 print:py-5">
        <div className={cn(edge, 'grid gap-x-12 gap-y-6 lg:grid-cols-[4fr_8fr]')}>
          <div className="grid content-start gap-3">
            <h2 id="sources" className="heading-section">
              Sources
            </h2>
            <p className="max-w-[44ch] text-sm leading-6">
              These are Statly’s numbers, checked against the published trade on {METHOD_CHECKED_ON}
              . The AFL and its clubs have not endorsed them.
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
