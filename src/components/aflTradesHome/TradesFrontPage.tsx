import type { CSSProperties } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';

import { ClubBadge } from '@/components/aflTradeStory/ClubBadge';
import { formatSigned, tradeStoryHref } from '@/components/aflTradeStory/tradePageModel';
import {
  biggestWins,
  tradeLadderByYear,
  tradesListClubs,
  tradesListHref,
  tradeYearSummaries,
} from '@/components/aflTradeStory/tradesListQuery';
import { generalManagerLadder } from '@/components/aflGeneralManagers/generalManagerLadder';
import {
  CAMERON_STANDFIRST,
  CAMERON_STORY_PATH,
  CameronTitle,
  STORY_COLLAGE_CLASS,
} from '@/components/aflStories/CameronMasthead';
import { focusOutline } from '@/components/ui/controlStyles';
import { guernseyBackground } from '@/lib/clubGuernseys';
import { ClubLogoRow } from './ClubLogoRow';
import { FeaturedTradesStrip } from './FeaturedTradesStrip';
import { selectFeaturedTrades } from './featuredTrades';
import { GeneralManagerBoard } from './GeneralManagerBoard';
import { TradeLadder } from './TradeLadder';
import { RecordBanner } from './RecordBanner';
import { TradeMarketHero } from './TradeMarketHero';
import { WinsDeck } from './WinsDeck';
import { winsDeckCards } from './winsDeckModel';
import { CameronTimeline } from '@/components/aflStories/CameronTimeline';
import type { AflTradeStorySampleList } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/**
 * The home page while the trade pages are live (owner, 2026-11-16: "a home page that draws someone
 * in"). It opens on the owner's paper collage of one trade, the Jeremy Cameron story, which leads to
 * that story. Under it sits every club's badge, each a link to that club's trades (owner,
 * 2026-12-04); then the story's years, with the record deal's trade slip under them (owner,
 * 2026-12-04), which leads to the trade itself; then the trade ladder with years to pick, the
 * biggest wins as a deck of deal cards and a chart of each season's biggest win. Real numbers only,
 * original sketches and badges, and no player imagery or club logos.
 */

// Whole-row links draw the dashed outline just inside their edge, as the trade ladder's rows do.
const rowFocusOutline =
  'focus-visible:outline-[3px] focus-visible:outline-offset-[-3px] focus-visible:outline-dashed focus-visible:outline-ring';
// The hero's edges (`.mh-edge` in marketHero.css), so every section lines up with its words.
const container = 'mh-edge';
const sectionTitle = 'font-display text-5xl font-extrabold leading-[1.08] sm:text-6xl';
export function TradesFrontPage({ list }: { list: AflTradeStorySampleList }) {
  const { stories } = list;
  const ladderYears = tradeLadderByYear(stories);
  // Oldest first, so the season chart reads left to right.
  const seasons = tradeYearSummaries(stories).reverse();
  const tallestSeason = Math.max(
    1,
    ...seasons.map(({ biggest, projectedBiggest }) => (biggest ?? projectedBiggest)?.net ?? 0)
  );
  const nextWins = biggestWins(stories, 6);
  const generalManagers = generalManagerLadder(stories);
  // The trade the lead story is about: the one that sent Jeremy Cameron to Geelong.
  const received = stories.flatMap((story) =>
    (story.results ?? []).map((result) => ({ story, result }))
  );
  const cameron = received.find(({ result }) =>
    result.received.some((name) => name.includes('Jeremy Cameron'))
  );
  const featuredTrades = selectFeaturedTrades(stories, {
    count: 4,
    excludeTradeId: cameron?.story.tradeId,
  });

  return (
    <>
      {/* The hero and the record deal are the story collage exception (style guide, "Owner
          decisions"); data-collage keeps them out of the brand conformance check. */}
      <section
        aria-labelledby="front-heading"
        className={`mh ${STORY_COLLAGE_CLASS.replace(/^sc /u, '')}`}
        data-collage
      >
        <TradeMarketHero headingId="front-heading" />
      </section>

      <ClubLogoRow clubs={tradesListClubs(stories)} />

      <section aria-label="The record deal" className={STORY_COLLAGE_CLASS} data-collage>
        <div className="mh-edge flex flex-col gap-12 pt-4 pb-12">
          <div
            id="record-deal"
            className="flex scroll-mt-20 flex-wrap items-end gap-x-12 gap-y-6 pt-4"
          >
            <div className="[--sc-title-size:clamp(2.75rem,4.8vw,4.875rem)]">
              <CameronTitle as="p" />
            </div>
            <div className="flex max-w-xl flex-[1_1_22rem] flex-col gap-4">
              <p className="text-xl/[1.45] italic">{CAMERON_STANDFIRST}</p>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
                <Link href={CAMERON_STORY_PATH} className="sc-more sc-label">
                  Read the story
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
          <CameronTimeline base={CAMERON_STORY_PATH} hint="Pick a year to read that chapter" />
          {cameron ? (
            <RecordBanner
              href={tradeStoryHref(cameron.story.tradeId, 'public')}
              clubName={cameron.result.clubName}
              result={formatSigned(cameron.result.net)}
            />
          ) : null}
          <p className="flex flex-wrap gap-x-6 gap-y-1 text-lg">
            <Link href="/afl/trades" className="inline-flex min-h-11 items-center">
              See every trade
            </Link>
            <Link href="/afl/trades/method" className="inline-flex min-h-11 items-center">
              How the numbers work
            </Link>
          </p>
        </div>
      </section>

      <div className={`${container} grid grid-cols-[minmax(0,1fr)] gap-14 py-12 lg:py-16`}>
        <FeaturedTradesStrip trades={featuredTrades} titleClassName={sectionTitle} />
        {ladderYears.length > 0 ? <TradeLadder years={ladderYears} /> : null}
        <GeneralManagerBoard ladder={generalManagers} titleClassName={sectionTitle} />
        {nextWins.length > 0 ? (
          <section aria-labelledby="next-wins">
            <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-b-4 border-foreground pb-3">
              <h2 id="next-wins" className={sectionTitle}>
                The biggest wins
              </h2>
              <Link
                href={tradesListHref({ year: null, club: null, sort: 'biggest' })}
                className={`inline-flex min-h-11 items-center text-sm font-semibold underline underline-offset-4 ${focusOutline}`}
              >
                Every trade
              </Link>
            </div>
            <p className="mt-4 max-w-[60ch] text-pretty text-lg leading-relaxed text-muted-foreground">
              These trades left one club furthest ahead. Each band pinches at the trade, then widens
              or narrows with that club&apos;s net PAV at each season&apos;s end. Its lines come in
              from the left in another club&apos;s colour and turn to the winner&apos;s. All cards
              share one scale. A ring below the line marks a season the club was behind.{' '}
              <span className="max-md:hidden">Inspect a season to read it.</span>
            </p>
            {/* The deal deck (owner, 2026-12-02, canvas "E. Trade motion"): it magnifies like the
                Dock, and each card draws its deal as fine lines in the two clubs' colours. */}
            <WinsDeck cards={winsDeckCards(nextWins)} />
          </section>
        ) : null}

        <section aria-labelledby="by-season">
          <h2 id="by-season" className={`border-b-4 border-foreground pb-3 ${sectionTitle}`}>
            Season by season
          </h2>
          {/* One chart of each year's biggest win, oldest first (owner, 2026-11-27): columns from
              sm up, bars on phones. Each bar wears the winning club's guernsey (owner,
              2026-12-10), so the chart is an illustration. A year with no season played since
              draws its biggest projected win in full colour with a dashed cobalt edge (owner,
              2026-12-10: a faded jumper lost the club), and the word "projected". */}
          <ol data-illustration className="mt-6 grid gap-4 sm:mt-10 sm:grid-cols-8 sm:gap-0">
            {seasons.map(({ year, trades, biggest, projectedBiggest }) => {
              const win = biggest ?? projectedBiggest;
              const share = win === null ? 0 : Math.max(win.net, 0) / tallestSeason;
              return (
                <li key={year}>
                  <Link
                    href={tradesListHref({ year, club: null, sort: 'newest' })}
                    style={{ '--share': share } as CSSProperties}
                    className={`grid h-full grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1.5 transition hover:bg-muted sm:flex sm:flex-col sm:justify-end sm:gap-0 ${rowFocusOutline}`}
                  >
                    <span className="col-start-1 row-span-2 row-start-1 sm:order-last sm:w-full sm:border-t-4 sm:border-foreground sm:px-1.5 sm:pt-2.5">
                      <span className="block font-display text-3xl font-extrabold leading-none tabular-nums">
                        {year}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">
                        {trades} trades
                      </span>
                    </span>
                    {win === null ? (
                      <span className="col-start-2 row-start-1 text-sm text-muted-foreground sm:px-1.5 sm:pb-2">
                        No result yet
                      </span>
                    ) : (
                      <span className="col-start-2 row-start-1 flex flex-wrap items-center gap-x-2 sm:w-full sm:flex-col sm:items-start sm:gap-1 sm:px-1.5 sm:pb-2">
                        {biggest === null ? (
                          <span className="font-hand text-2xl leading-none text-primary">
                            projected
                          </span>
                        ) : null}
                        <ClubBadge clubName={win.clubName} />
                        <b className="font-display text-xl font-extrabold leading-none tabular-nums text-foreground">
                          {formatSigned(win.net)}
                        </b>
                      </span>
                    )}
                    <span
                      aria-hidden="true"
                      style={win === null ? undefined : barBackground(win.clubName)}
                      className={`col-start-2 row-start-2 block h-6 [background:var(--bar-across)] sm:[background:var(--bar-up)] w-[calc(var(--share)*100%)] border-2 sm:mx-1.5 sm:h-[calc(var(--share)*14rem)] sm:w-auto sm:self-stretch sm:border-b-0 ${
                        biggest === null ? 'border-dashed border-primary' : 'border-foreground'
                      }`}
                    />
                  </Link>
                </li>
              );
            })}
          </ol>
          <p className="mt-4 text-sm text-muted-foreground">
            Each bar is that year&rsquo;s biggest single win. A dashed bar is a projection: no
            season has been played since those trades.
          </p>
        </section>
      </div>
    </>
  );
}

/**
 * A season's bar in the winning club's guernsey, lying down on phones and standing from sm up. Set as
 * two custom properties the bar's classes pick from.
 */
function barBackground(clubName: string): CSSProperties {
  return {
    '--bar-across': guernseyBackground(clubName, 'across'),
    '--bar-up': guernseyBackground(clubName, 'up'),
  } as CSSProperties;
}
