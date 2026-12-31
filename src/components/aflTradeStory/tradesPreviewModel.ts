import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

import {
  clubSlug,
  filterTrades,
  tooEarly,
  tradeLadder,
  type TradesListQuery,
  type TradesListRow,
} from './tradesListQuery';

/**
 * The trade list's rail counts, its rows and the preview's "Where next" links, all from the list's
 * own summaries: the page needs no read beyond the list and the one previewed story.
 */

type Summary = AflTradeStorySampleSummary;
type Result = NonNullable<TradesListRow['results']>[number];

const involves = (story: TradesListRow, slug: string) =>
  story.clubNames.some((name) => clubSlug(name) === slug);

/**
 * The trade the preview shows: the one the address names while the filters list it, even when a search
 * leaves it out, else the list's first.
 */
export const openTrade = <Row extends TradesListRow>(
  stories: readonly Row[],
  query: TradesListQuery
): Row | null =>
  filterTrades(stories, { ...query, search: undefined }).find(
    ({ tradeId }) => tradeId === query.trade
  ) ??
  filterTrades(stories, query)[0] ??
  null;

/**
 * A received asset that is a player: picks are named "2023 pick 46" or "2024 round 2 (Sydney)". The
 * one other label in the bundle, "Special draft entitlement", appears once, so it never matches.
 */
const isPlayer = (label: string) => !/^\d{4} /u.test(label);

/** Other trades a player in this one was also part of, oldest first. */
export function samePlayerTrades(
  stories: readonly Summary[],
  story: Summary
): { player: string; story: Summary }[] {
  const players = new Set(
    (story.results ?? []).flatMap(({ received }) => received.filter(isPlayer))
  );
  return stories
    .filter((other) => other.tradeId !== story.tradeId)
    .flatMap((other) => {
      const player = (other.results ?? [])
        .flatMap(({ received }) => received)
        .find((label) => players.has(label));
      return player ? [{ player, story: other }] : [];
    })
    .sort((left, right) => left.story.year - right.story.year);
}

/** Trades per year for the chosen club (or every club), and over every year. */
export function yearCounts(stories: readonly TradesListRow[], club: string | null) {
  const mine = club === null ? stories : stories.filter((story) => involves(story, club));
  const byYear = new Map<number, number>();
  for (const { year } of mine) byYear.set(year, (byYear.get(year) ?? 0) + 1);
  return { all: mine.length, byYear };
}

/** Each club's trades in one year, in several (an array) or in every year (null). */
export function clubCounts(
  stories: readonly TradesListRow[],
  year: number | readonly number[] | null
) {
  const inYear =
    year === null
      ? stories
      : stories.filter((story) =>
          typeof year === 'number' ? story.year === year : year.includes(story.year)
        );
  const bySlug = new Map<string, number>();
  for (const story of inYear)
    for (const name of story.clubNames)
      bySlug.set(clubSlug(name), (bySlug.get(clubSlug(name)) ?? 0) + 1);
  return { all: inYear.length, bySlug };
}

/**
 * A club's trades over every year, counted as the list counts them, and its combined result as the
 * trade ladder counts it: a projected trade joins the result once a season has been played since it.
 */
export function clubTotals(stories: readonly Summary[], slug: string) {
  const trades = yearCounts(stories, slug).all;
  const net = tradeLadder(stories).find((row) => row.slug === slug)?.net ?? 0;
  return { trades, net };
}

/**
 * A row's lead side: the chosen club when it is in the trade, else the club ahead, or the trade's
 * first club while part of it has no value yet, so the row does not name a club as ahead. Null when
 * the trade has no results yet.
 */
export function rowSides(
  story: TradesListRow,
  club: string | null
): { lead: Result; others: Result[] } | null {
  const results = story.results ?? [];
  if (results.length === 0) return null;
  const lead =
    results.find((result) => club !== null && clubSlug(result.clubName) === club) ??
    (tooEarly(story)
      ? results[0]!
      : results.reduce((top, result) => (result.net > top.net ? result : top)));
  return { lead, others: results.filter((result) => result !== lead) };
}
