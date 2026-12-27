import Link from 'next/link';

import { generalManagersAt } from '@/components/aflGeneralManagers/generalManagerLadder';
import { AFL_GENERAL_MANAGER_TENURES } from '@/components/aflGeneralManagers/generalManagers';
import { TradePageNotice } from '@/components/aflTradeStory/TradePageNotice';
import '@/components/aflTradeStory/tradeStory.css';
import {
  clubChainsHref,
  nameList,
  tradeStoriesHref,
  tradeStoryHref,
} from '@/components/aflTradeStory/tradePageModel';
import { tradeLadder, tradesListClubs } from '@/components/aflTradeStory/tradesListQuery';
import { focusOutline } from '@/components/ui/controlStyles';
import { ShareButton } from '@/components/ui/ShareButton';
import type {
  AflTradeClubChainsModel,
  AflTradeStorySampleSummary,
} from '@/server/aflTradeIntelligence/development/tradeStorySamples';

import { ChainPlayer } from './ChainPlayer';
import { clubPosters } from './clubPoster';
import { ClubRivals } from './ClubRivals';
import './clubTrades.css';
import { ClubTradesHero } from './ClubTradesHero';
import { ClubTradesList } from './ClubTradesList';
import { clubTotals, tradeLabel, tradeYears, type ClubTrade } from './clubTradesModel';
import { ClubTradesTotals } from './ClubTradesTotals';
import { TradeExplorer } from './TradeExplorer';

/** The smaller chains after these are still in the full list. */
const CHAINS_PLAYED = 6;

const WRAP = 'mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-10';

/**
 * One club's trades (owner, 2026-12-26): its best and worst trade as a poster, its total, every trade
 * on one chart, the clubs it traded with, and its pick chains played trade by trade. Private unless
 * the model's source says public.
 */
export function ClubTradesPage({
  model,
  stories,
}: {
  model: AflTradeClubChainsModel;
  /** Every trade on the site, for the club's place among the others. */
  stories: readonly AflTradeStorySampleSummary[];
}) {
  const { clubId, clubName: club, throughSeason } = model.chains;
  const { audience } = model.source;
  const trades: ClubTrade[] = model.page.trades.map((trade) => ({
    ...trade,
    label: tradeLabel(trade),
    href: tradeStoryHref(trade.id, audience),
  }));
  const { best, worst } = clubPosters(club, trades);
  const totals = clubTotals(trades);
  const ladder = tradeLadder(stories);
  const place = ladder.findIndex((row) => row.clubId === clubId) + 1;
  const met = new Set([club, ...trades.flatMap(({ clubs }) => clubs.map(({ name }) => name))]);
  const clubs = tradesListClubs(stories);
  const strangers = clubs.flatMap(({ name }) => (met.has(name) ? [] : [name]));
  const hrefs = Object.fromEntries(
    clubs.map((each) => [each.name, clubChainsHref(each.clubId, each.name, audience)])
  );
  const tenures = tradeYears(trades).map((year) => ({
    year,
    holders: generalManagersAt(AFL_GENERAL_MANAGER_TENURES, club, year),
  }));
  const heads = Object.fromEntries(
    tenures.flatMap(({ year, holders }) =>
      holders.length > 0 ? [[year, nameList(holders.map(({ person }) => person))]] : []
    )
  );
  const unconfirmed = [
    ...new Set(
      tenures.flatMap(({ holders }) =>
        holders.flatMap(({ confirmed, person }) => (confirmed ? [] : [person]))
      )
    ),
  ];
  // The public layout already provides the page's <main>.
  const Shell = audience === 'public' ? 'div' : 'main';
  return (
    <Shell className="afl-trade-story min-h-screen" data-surface="paper">
      {audience === 'public' ? null : (
        <div className={`${WRAP} pt-4`}>
          <TradePageNotice source={model.source} />
        </div>
      )}
      <header className="ground-cobalt relative overflow-hidden [--input:color-mix(in_srgb,var(--foreground)_65%,var(--brand-cobalt))] [--muted:color-mix(in_srgb,var(--foreground)_15%,var(--brand-cobalt))]">
        <div className={`${WRAP} relative pt-5`}>
          <div className="flex items-center justify-between gap-4">
            <nav aria-label="Breadcrumb" className="text-sm">
              <Link
                href={tradeStoriesHref(audience)}
                className={`inline-flex min-h-11 items-center underline underline-offset-4 ${focusOutline}`}
              >
                {audience === 'public' ? 'AFL trades' : 'Private trades'}
              </Link>{' '}
              / {club}
            </nav>
            {/* Private pages are not for sharing, as on the trade page. */}
            {audience === 'public' ? <ShareButton /> : null}
          </div>
          <ClubTradesHero club={club} best={best} worst={worst} />
        </div>
      </header>
      <ClubTradesTotals
        className={WRAP}
        totals={totals}
        place={place > 0 ? { position: place, clubs: ladder.length } : null}
        ladderHref={audience === 'public' ? '/afl#trade-ladder' : null}
      />
      <div className={`${WRAP} grid grid-cols-[minmax(0,1fr)] gap-16 py-14 lg:gap-24 lg:py-20`}>
        <TradeExplorer club={club} trades={trades} heads={heads} />
        <ClubRivals club={club} trades={trades} strangers={strangers} hrefs={hrefs} />
      </div>
      {model.page.chains.length > 0 ? (
        <section
          aria-labelledby="chains"
          className="ground-ink overflow-hidden py-14 [--muted:var(--brand-bar-hover)] lg:pt-20 lg:pb-10"
        >
          <div className={WRAP}>
            <ChainPlayer
              club={club}
              chains={model.page.chains.slice(0, CHAINS_PLAYED)}
              total={model.page.chains.length}
              trades={trades}
            />
          </div>
        </section>
      ) : null}
      <div className={`${WRAP} pt-14 pb-16 lg:pt-20`}>
        <ClubTradesList trades={trades} />
        <div className="mt-8 grid max-w-[80ch] gap-3 text-sm text-muted-foreground">
          {/* The total above explains its own asterisk. */}
          {!totals.provisional && trades.some(({ provisional }) => provisional) ? (
            <p>* A pick has no value yet, so it is left out and the number will move.</p>
          ) : null}
          {unconfirmed.length > 0 ? (
            <p>The start and finish dates for {nameList(unconfirmed)} are not confirmed yet.</p>
          ) : null}
          <p>
            Source: Statly trade values to the end of the {throughSeason} season. Values for players
            still at their club will move.
          </p>
        </div>
      </div>
    </Shell>
  );
}
