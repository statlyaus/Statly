import type { AflTradeStoryListResult } from '@/server/aflTradeIntelligence/development/tradeStoryListResults';
import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/**
 * The public trade list's filters and its previewed trade
 * (/afl/trades?year=2024&club=geelong&sort=biggest&trade=<id>, or year=2024,2023 for several years,
 * as the front page's ladder links them). They live in the address so a list
 * and the trade open beside it can be shared, bookmarked and read without scripts.
 */

type TradesListSort = 'newest' | 'biggest';

export interface TradesListQuery {
  /** One trade year, or null for every year (or for the several in `years`). */
  readonly year: number | null;
  /** Two or more trade years, newest first, when several are picked together; `year` is then null. */
  readonly years?: readonly number[];
  /** One club's slug, or null for every club. */
  readonly club: string | null;
  readonly sort: TradesListSort;
  /** The trade open in the preview, or null for the list's first row. */
  readonly trade: string | null;
}

/** A query without a preview: what filtering and every link from outside the list need. */
type TradesListFilter = Omit<TradesListQuery, 'trade'> & { readonly trade?: string | null };

interface TradesListClub {
  readonly clubId: string;
  readonly name: string;
  readonly slug: string;
}

type Param = string | string[] | undefined;
const first = (value: Param) => (Array.isArray(value) ? value[0] : value)?.trim() ?? '';

/** A club's name as an address word: "Western Bulldogs" is `western-bulldogs`. */
export const clubSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(/^-|-$/gu, '');

/** Every club in the list, by name. */
export function tradesListClubs(stories: readonly AflTradeStorySampleSummary[]): TradesListClub[] {
  const clubs = new Map<string, TradesListClub>();
  for (const story of stories)
    story.clubIds.forEach((clubId, index) => {
      const name = story.clubNames[index]!;
      clubs.set(clubId, { clubId, name, slug: clubSlug(name) });
    });
  return [...clubs.values()].sort((left, right) => left.name.localeCompare(right.name));
}

/** Every trade year in the list, newest first. */
export const tradesListYears = (stories: readonly AflTradeStorySampleSummary[]) =>
  [...new Set(stories.map(({ year }) => year))].sort((left, right) => right - left);

/** The year parameter's comma-separated parts, each known year once, and the parts it does not know. */
function readYears(params: Readonly<Record<string, Param>>, known: readonly number[]) {
  const parts = first(params.year)
    .toLowerCase()
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part !== '' && part !== 'all');
  const isKnown = (part: string) => known.includes(Number(part));
  return {
    all: first(params.year).toLowerCase() === 'all',
    years: known.filter((year) => parts.some((part) => Number(part) === year)),
    unknown: parts.filter((part) => !isKnown(part)),
  };
}

const readClub = (params: Readonly<Record<string, Param>>) => first(params.club).toLowerCase();
const SORTS: readonly string[] = ['newest', 'biggest'];

/**
 * Reads the address. With no year named the list shows the latest year, or every year once a club is
 * chosen (a club's trades are few enough to read together). An unknown year, club, sort or trade is
 * left out; `tradesListUnrecognised` names them so the page can say so.
 */
export function parseTradesListQuery(
  params: Readonly<Record<string, Param>>,
  stories: readonly AflTradeStorySampleSummary[]
): TradesListQuery {
  const known = tradesListYears(stories);
  const slug = readClub(params);
  const club = tradesListClubs(stories).some((clubOf) => clubOf.slug === slug) ? slug : null;
  const named = readYears(params, known);
  const tradeId = first(params.trade);
  const trade = stories.some((story) => story.tradeId === tradeId) ? tradeId : null;
  const sort = first(params.sort) === 'biggest' ? 'biggest' : 'newest';
  if (!named.all && named.years.length > 1)
    return { year: null, years: named.years, club, sort, trade };
  const year = named.all ? null : (named.years[0] ?? (club === null ? (known[0] ?? null) : null));
  return { year, club, sort, trade };
}

/** Longer values are cut, so an address cannot fill the page. */
const shown = (value: string) => (value.length > 40 ? `${value.slice(0, 40)}…` : value);

/**
 * What the address asked for that the list does not have, as "year 1999", "club fitzroy",
 * "order worst" or "trade <id>", in that order. Empty when everything was recognised.
 */
export function tradesListUnrecognised(
  params: Readonly<Record<string, Param>>,
  stories: readonly AflTradeStorySampleSummary[]
): string[] {
  const unknown = readYears(params, tradesListYears(stories)).unknown.map(
    (part) => `year ${shown(part)}`
  );
  const slug = readClub(params);
  if (slug !== '' && !tradesListClubs(stories).some((club) => club.slug === slug))
    unknown.push(`club ${shown(slug)}`);
  const sort = first(params.sort);
  if (sort !== '' && !SORTS.includes(sort)) unknown.push(`order ${shown(sort)}`);
  const tradeId = first(params.trade);
  if (tradeId !== '' && !stories.some((story) => story.tradeId === tradeId))
    unknown.push(`trade ${shown(tradeId)}`);
  return unknown;
}

/** The address of the list under a query, always naming the year so a link means what it shows. */
export function tradesListHref(query: TradesListFilter): string {
  const year =
    query.years !== undefined && query.years.length > 1
      ? query.years.join(',')
      : query.year === null
        ? 'all'
        : String(query.year);
  const params = new URLSearchParams({ year });
  if (query.club !== null) params.set('club', query.club);
  if (query.sort === 'biggest') params.set('sort', 'biggest');
  if (query.trade) params.set('trade', query.trade);
  return `/afl/trades?${params.toString()}`;
}

/** The biggest swing in a trade: the largest net either way, or 0 when the trade has no results. */
const tradeSwing = (story: AflTradeStorySampleSummary) =>
  Math.max(0, ...(story.results ?? []).map(({ net }) => Math.abs(net)));

/** The trades a query shows, in its order. "Newest" keeps the list's own order within a year. */
export function filterTrades(
  stories: readonly AflTradeStorySampleSummary[],
  query: TradesListFilter
): AflTradeStorySampleSummary[] {
  const shown = stories.filter(
    (story) =>
      (query.years !== undefined && query.years.length > 1
        ? query.years.includes(story.year)
        : query.year === null || story.year === query.year) &&
      (query.club === null || story.clubNames.some((name) => clubSlug(name) === query.club))
  );
  return query.sort === 'biggest'
    ? [...shown].sort((left, right) => tradeSwing(right) - tradeSwing(left))
    : [...shown].sort((left, right) => right.year - left.year);
}

export interface TradeWin {
  readonly story: AflTradeStorySampleSummary;
  readonly clubName: string;
  readonly net: number;
  readonly received: readonly string[];
  /** The winning club's whole result: what each received asset earned, and its net season by season. */
  readonly result: AflTradeStoryListResult;
}

/**
 * A trade no season has been played since: its results are projections, listed and labelled but
 * never counted as a win or on the ladder.
 */
const projected = (story: AflTradeStorySampleSummary) =>
  (story.results ?? []).some((result) => result.projected);

/**
 * The largest settled-so-far wins: one per trade, its best club, provisional and projected results
 * left out.
 */
export function biggestWins(
  stories: readonly AflTradeStorySampleSummary[],
  count: number
): TradeWin[] {
  return stories
    .flatMap((story) => {
      const results = story.results ?? [];
      if (
        results.length === 0 ||
        projected(story) ||
        results.some(({ provisional }) => provisional)
      )
        return [];
      const best = results.reduce((top, result) => (result.net > top.net ? result : top));
      return [
        { story, clubName: best.clubName, net: best.net, received: best.received, result: best },
      ];
    })
    .sort((left, right) => right.net - left.net)
    .slice(0, count);
}

export interface TradeLadderRow extends TradesListClub {
  /** The club's combined result over every trade in the list. */
  readonly net: number;
  /** Trades the club is ahead on, and behind on, so far. */
  readonly ahead: number;
  readonly behind: number;
  /** A value in one of its trades is not in yet, so the total will move. */
  readonly provisional: boolean;
}

/**
 * Each club's combined result across the given trades, best first. Results add up because each
 * trade values an asset once, at the club that received it.
 */
function clubNetTotals(stories: readonly AflTradeStorySampleSummary[]): TradeLadderRow[] {
  const rows = new Map<string, TradeLadderRow>();
  for (const story of stories)
    for (const result of story.results ?? []) {
      const row = rows.get(result.clubId) ?? {
        clubId: result.clubId,
        name: result.clubName,
        slug: clubSlug(result.clubName),
        net: 0,
        ahead: 0,
        behind: 0,
        provisional: false,
      };
      const settled = Number(Math.abs(result.net).toFixed(1)) === 0;
      rows.set(result.clubId, {
        ...row,
        net: row.net + result.net,
        ahead: row.ahead + (!settled && result.net > 0 ? 1 : 0),
        behind: row.behind + (!settled && result.net < 0 ? 1 : 0),
        provisional: row.provisional || result.provisional,
      });
    }
  return byResult([...rows.values()]);
}

/**
 * The trade ladder: every club's combined result across the list's trades, best first. A club's
 * results add up because each trade values an asset once, at the club that received it. A projected
 * trade joins once a season has been played since it.
 */
export function tradeLadder(stories: readonly AflTradeStorySampleSummary[]): TradeLadderRow[] {
  return clubNetTotals(stories.filter((candidate) => !projected(candidate)));
}

const byResult = (rows: TradeLadderRow[]) =>
  rows.sort((left, right) => right.net - left.net || left.name.localeCompare(right.name));

/** The ladder of each trade year, oldest first, for picking years on the front page. */
export const tradeLadderByYear = (stories: readonly AflTradeStorySampleSummary[]) =>
  [...tradesListYears(stories)]
    .reverse()
    .map((year) => ({ year, rows: tradeLadder(stories.filter((story) => story.year === year)) }))
    .filter(({ rows }) => rows.length > 0);

/** Several years' ladders as one: each club's results add up, as they do across trades. */
export function combineLadders(ladders: readonly (readonly TradeLadderRow[])[]): TradeLadderRow[] {
  const rows = new Map<string, TradeLadderRow>();
  for (const row of ladders.flat()) {
    const sum = rows.get(row.clubId);
    rows.set(
      row.clubId,
      sum
        ? {
            ...sum,
            net: sum.net + row.net,
            ahead: sum.ahead + row.ahead,
            behind: sum.behind + row.behind,
            provisional: sum.provisional || row.provisional,
          }
        : row
    );
  }
  return byResult([...rows.values()]);
}

export interface TradeYearSummary {
  readonly year: number;
  readonly trades: number;
  /** Number of trades the winning club took part in that year (0 when no club has a result). */
  readonly winnerTrades: number;
  /** The club with the year's biggest settled-so-far net win, when it has one. */
  readonly biggest: TradeLadderRow | null;
  /**
   * A year with no settled result yet (no season played since): the club with the biggest projected
   * net win across the year's trades, so the home page can draw it as a projection. Null whenever
   * `biggest` is set.
   */
  readonly projectedBiggest: TradeLadderRow | null;
  /** The club second on net PAV for that year (settled, or projected when `biggest` is null). */
  readonly runnerUp: TradeLadderRow | null;
}

/** Each trade year, newest first: its trades and the club with the biggest net win (or projected net win). */
export const tradeYearSummaries = (
  stories: readonly AflTradeStorySampleSummary[]
): TradeYearSummary[] =>
  tradesListYears(stories).map((year) => {
    const inYear = stories.filter((story) => story.year === year);
    const settled = tradeLadder(inYear);
    const projectedRows = settled.length === 0 ? clubNetTotals(inYear.filter(projected)) : [];
    const biggest = settled[0] ?? null;
    const projectedBiggest = biggest === null ? (projectedRows[0] ?? null) : null;
    const winner = biggest ?? projectedBiggest;
    const runnerUp = biggest !== null ? (settled[1] ?? null) : (projectedRows[1] ?? null);
    const winnerTrades =
      winner === null ? 0 : inYear.filter((story) => story.clubIds.includes(winner.clubId)).length;
    return {
      year,
      trades: inYear.length,
      winnerTrades,
      biggest,
      projectedBiggest,
      runnerUp,
    };
  });
