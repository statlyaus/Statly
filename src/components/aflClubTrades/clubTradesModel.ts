import { formatPav, formatSigned, pickLabelText } from '@/components/aflTradeStory/tradePageModel';
import type {
  AflTradeClubPageAsset,
  AflTradeClubPageChain,
  AflTradeClubPageTrade,
} from '@/server/aflTradeIntelligence/valuation/clubTradePage';

/**
 * What a club's trades page says and picks out (owner, 2026-12-26), worked out from its trades alone
 * so all 18 clubs get the same page. Pure, and safe to import in the browser.
 */

export type ClubTradeAsset = AflTradeClubPageAsset;

/** A trade with the name it goes by on this page and its own page's address. */
export interface ClubTrade extends AflTradeClubPageTrade {
  readonly label: string;
  readonly href: string;
}

/** As the page shows it, so a net of 0.04 is level and never "ahead". */
export const shownPav = (value: number) => Number(value.toFixed(1)) || 0;

/** A season has been played since the trade and every club's values are in, so it has a result. */
export const settled = ({ early, projected }: AflTradeClubPageTrade) => !early && !projected;

/** A net or sum as shown: signed, and starred while one of its values is not in yet. */
export const netText = ({ net, provisional }: { net: number; provisional: boolean }) =>
  `${formatSigned(net)}${provisional ? '*' : ''}`;

/** "Essendon’s", "Western Bulldogs’", "GWS’s". */
export const possessive = (club: string) => `${club}${club.endsWith('s') ? '’' : '’s'}`;

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'];
export const countWord = (count: number) => WORDS[count] ?? String(count);

/** Straight apostrophes in names become typographic ones, as in the page's own words. */
export const nameText = (name: string) => name.replace(/'/gu, '’');

/**
 * A pick's label without the club in brackets ("2024 pick 9 (Essendon)" is "2024 pick 9"): the page
 * has already said who gave it. A draft board's label keeps its own form.
 */
export const pickText = (label: string) =>
  /^\d{4} /u.test(label) ? label.replace(/ \([^)]*\)$/u, '') : pickLabelText(label).shown;

export const pavText = (value: number | null) => (value === null ? '*' : formatPav(value));

export interface ClubTradePlayer {
  readonly player: string;
  readonly pav: number;
  /** The picks that became him or helped match his bid; 0 when he was traded himself. */
  readonly picks: number;
  readonly share: boolean;
  readonly at: string | null;
}

/** The players in a side, each once however many picks went into him, worth most first. */
export function sidePlayers(assets: readonly ClubTradeAsset[]): ClubTradePlayer[] {
  const players = new Map<string, ClubTradePlayer>();
  for (const { player, pav, pick, share, at } of assets) {
    if (player === null) continue;
    const key = `${player}|${pick === null}|${at}`;
    const seen = players.get(key);
    players.set(key, {
      player,
      pav: (seen?.pav ?? 0) + (pav ?? 0),
      picks: (seen?.picks ?? 0) + (pick === null ? 0 : 1),
      share,
      at,
    });
  }
  return [...players.values()].sort((left, right) => right.pav - left.pav);
}

/** The players the club itself had, else those its picks became after it passed them on. */
export function ownPlayers(assets: readonly ClubTradeAsset[]) {
  const players = sidePlayers(assets);
  const own = players.filter(({ at }) => at === null);
  return own.length > 0 ? own : players;
}

/** The name a trade goes by: the player worth most on the side that came out ahead. */
export function tradeLabel({
  net,
  got,
  gave,
}: Pick<AflTradeClubPageTrade, 'net' | 'got' | 'gave'>): string {
  // What the club gave counts wherever it went next, as on the poster.
  const [ours, theirs] = [ownPlayers(got)[0], sidePlayers(gave)[0]];
  const [first, second] = net >= 0 ? [got, gave] : [gave, got];
  const player = net >= 0 ? (ours ?? theirs) : (theirs ?? ours);
  if (player) return nameText(player.player);
  const pick = [...first, ...second].find((asset) => asset.pick !== null)?.pick;
  if (!pick) return 'Trade';
  const text = pickText(pick);
  return /pick|entitlement/iu.test(text) ? text : `${text} pick`;
}

/* The totals */

export interface ClubTotals {
  readonly net: number;
  readonly provisional: boolean;
  readonly won: number;
  readonly lost: number;
  readonly level: number;
  /** Too early to call, or no season played since. */
  readonly open: number;
  /** The first and last year of the trades in `net`; null while there are none. */
  readonly years: readonly [number, number] | null;
}

/** The club's sum and record, by the trade ladder's own rules (`tradeLadder`). */
export function clubTotals(trades: readonly ClubTrade[]): ClubTotals {
  const played = trades.filter(({ projected }) => !projected);
  const results = trades.filter(settled).map(({ net }) => Math.sign(shownPav(net)));
  const count = (sign: number) => results.filter((result) => result === sign).length;
  const years = played.map(({ year }) => year);
  return {
    net: played.reduce((sum, { net }) => sum + net, 0),
    provisional: played.some(({ provisional }) => provisional),
    won: count(1),
    lost: count(-1),
    level: count(0),
    open: trades.length - results.length,
    years: years.length > 0 ? [Math.min(...years), Math.max(...years)] : null,
  };
}

/* The chart */

/** Every trade by year, and the best first inside each. */
export const byYear = (trades: readonly ClubTrade[]) =>
  [...trades].sort((left, right) => left.year - right.year || right.net - left.net);

export const tradeYears = (trades: readonly ClubTrade[]) => [
  ...new Set(byYear(trades).map(({ year }) => year)),
];

/** The years between the club's first and last trade in which it made none. */
export function quietYears(years: readonly number[]): number[] {
  const first = years[0] ?? 0;
  return Array.from({ length: (years.at(-1) ?? 0) - first + 1 }, (_, at) => first + at).filter(
    (year) => !years.includes(year)
  );
}

/** The chart's room above and below the line, with space for a name past the longest bars. */
export function chartScale(trades: readonly ClubTrade[]) {
  const up = Math.max(0, ...trades.map(({ net }) => net));
  const down = Math.max(0, ...trades.map(({ net }) => -net));
  const reach = up + down || 1;
  const step = [1, 2, 5, 10, 25, 50, 100, 200].find((size) => reach / size <= 5) ?? 500;
  const lines = Array.from({ length: 11 }, (_, at) => (5 - at) * step).filter(
    (value) => value !== 0 && value <= up && -value <= down
  );
  return { top: up + reach * 0.09, span: reach * 1.24, lines };
}

/** The trade the chart opens on: the second-biggest win, since the poster has shown the biggest. */
export function openingTrade(trades: readonly ClubTrade[]): ClubTrade | undefined {
  const ranked = trades.filter(settled).sort((left, right) => right.net - left.net);
  return ranked[1] ?? ranked[0] ?? trades[0];
}

/* The other clubs */

/** One trade as it stands between the club and one other, named by what passed between the two. */
export interface ClubRivalTrade {
  readonly id: string;
  readonly year: number;
  readonly href: string;
  readonly label: string;
  readonly net: number;
  readonly provisional: boolean;
}

export interface ClubRival {
  readonly name: string;
  readonly net: number;
  readonly provisional: boolean;
  /** Newest first. */
  readonly trades: readonly ClubRivalTrade[];
}

/** The club's result against each other club, best first. A projected trade waits for a season. */
export function clubRivals(trades: readonly ClubTrade[]): ClubRival[] {
  const rivals = new Map<string, ClubRival>();
  for (const trade of [...byYear(trades)].reverse()) {
    if (trade.projected) continue;
    const { id, year, href } = trade;
    for (const { name, net } of trade.clubs) {
      const between = (assets: readonly ClubTradeAsset[]) =>
        assets.filter(({ other }) => other === undefined || other === name);
      const got = between(trade.got);
      const gave = between(trade.gave);
      const provisional = [...got, ...gave].some(({ pav }) => pav === null);
      const rival = rivals.get(name) ?? { name, net: 0, provisional: false, trades: [] };
      rivals.set(name, {
        name,
        net: rival.net + net,
        provisional: rival.provisional || provisional,
        trades: [
          ...rival.trades,
          { id, year, href, net, provisional, label: tradeLabel({ net, got, gave }) },
        ],
      });
    }
  }
  return [...rivals.values()].sort(
    (left, right) => right.net - left.net || left.name.localeCompare(right.name)
  );
}

/** The other club it has dealt with most, and of those the most lopsided. */
export const openingRival = (rivals: readonly ClubRival[]) =>
  [...rivals].sort(
    (left, right) =>
      right.trades.length - left.trades.length || Math.abs(right.net) - Math.abs(left.net)
  )[0];

/* The chains */

export interface ClubChain extends AflTradeClubPageChain {
  readonly name: string;
  /** False when the club ended with no player, so the chain goes by its years. */
  readonly player: boolean;
}

/**
 * Each chain under the player worth most to the club at its end. One that ends with no player, or on
 * a name already used, goes by its years.
 */
export function namedChains(
  chains: readonly AflTradeClubPageChain[],
  trades: readonly ClubTrade[]
): ClubChain[] {
  const used = new Set<string>();
  return chains.map((chain) => {
    const years = chain.tradeIds.map((id) => trades.find((trade) => trade.id === id)!.year);
    const span =
      years[0] === years.at(-1) ? String(years[0]) : `${years[0]} to ${String(years.at(-1))}`;
    // Not one it got and traded away again, who is on both sides.
    const gone = new Set(chain.gave.map(({ player }) => player));
    const player = ownPlayers(chain.got.filter((asset) => !gone.has(asset.player)))[0];
    let name = player ? nameText(player.player) : span;
    if (used.has(name)) name = player ? `${name}, ${span}` : `${span}, chain ${used.size + 1}`;
    used.add(name);
    return { ...chain, name, player: player !== undefined };
  });
}
