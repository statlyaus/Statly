import { buildAflTradeClubChains, type AflTradeClubChain } from './clubTradeChains';
import { AflTradeStoryIndex, type AflTradeStoryHopRef } from './realizedTradeStoryAssets';
import type {
  AflTradeStoryAsset,
  AflTradeStoryLines,
  AflTradeStoryNames,
} from './realizedTradeStoryContracts';
import type { AflTradeStructureTrade } from './tradeStructureContracts';

/**
 * One club's public trades page (owner, 2026-12-26): every trade with what the club got and gave, and
 * each chain with the picks that link its trades. It adds no value of its own: nets and chains are
 * `buildAflTradeClubChains`'s, and every asset is read exactly as its trade's own page reads it.
 */

export interface AflTradeClubPageAsset {
  /** Unique on the club's page, and short because the page sends it to the browser. */
  readonly id: string;
  /** The pick's label; null for a player. */
  readonly pick: string | null;
  /** The player traded, or the one the pick became. Null while a pick has become nobody. */
  readonly player: string | null;
  /** Null while the value is not in yet. */
  readonly pav: number | null;
  /** The pick helped match a bid for the player, so its value is a share of his. */
  readonly share: boolean;
  readonly unused: boolean;
  /** Where the player's value counts, when that is not the club that received the asset. */
  readonly at: string | null;
  /** Players the pick also became, through the points its bid left over. Their value is in `pav`. */
  readonly plus?: readonly string[];
  /** In a trade of three or more clubs, the club on the other end of this asset. */
  readonly other?: string;
}

export interface AflTradeClubPageTrade {
  readonly id: string;
  readonly year: number;
  readonly net: number;
  /** One of this club's own values is not in yet, so its net is starred. */
  readonly provisional: boolean;
  readonly projected: boolean;
  /** A value on any club's side is not in yet: the whole trade is too early to call (owner, 2026-12-26). */
  readonly early: boolean;
  /** The other clubs, each with this club's net on what passed between the two. They sum to `net`. */
  readonly clubs: readonly { readonly name: string; readonly net: number }[];
  /** Highest value first, as on the trade's own page. */
  readonly got: readonly AflTradeClubPageAsset[];
  readonly gave: readonly AflTradeClubPageAsset[];
}

/** Picks the club got in one trade of a chain and passed on in another. */
export interface AflTradeClubPageLink {
  readonly from: string;
  readonly to: string;
  /** The assets they came in as, and the ones they left as, by id. */
  readonly got: readonly string[];
  readonly gave: readonly string[];
}

export interface AflTradeClubPageChain {
  /** Oldest first; within a year, a trade that got a pick comes before the one that passed it on. */
  readonly tradeIds: readonly string[];
  readonly links: readonly AflTradeClubPageLink[];
  readonly net: number;
  /** What is left once each pick the club got and passed on cancels out. */
  readonly got: readonly AflTradeClubPageAsset[];
  readonly gave: readonly AflTradeClubPageAsset[];
  /**
   * The part of `net` that `got` less `gave` does not show: a pick passed on can be valued at one date
   * in the trade that got it and another in the trade that passed it on. Zero when no dates differ.
   */
  readonly redated: number;
}

export interface AflTradeClubPage {
  readonly trades: readonly AflTradeClubPageTrade[];
  /** Largest absolute net first. */
  readonly chains: readonly AflTradeClubPageChain[];
}

const known = ({ value }: AflTradeStoryAsset) => (value.kind === 'known' ? value.pav : null);

/** Highest value first; an asset with no value yet goes last. */
const byValue = (left: AflTradeClubPageAsset, right: AflTradeClubPageAsset) =>
  (right.pav ?? -Infinity) - (left.pav ?? -Infinity) || 0;

/** The players each pick also became through its bid's leftover points, by the pick's asset id. */
export type AflTradeClubPageLeftovers = ReadonlyMap<string, readonly string[]>;

function pageAsset(
  asset: AflTradeStoryAsset,
  id: string,
  leftovers: AflTradeClubPageLeftovers
): AflTradeClubPageAsset {
  const { outcome } = asset;
  const holder = outcome.kind === 'player' || outcome.kind === 'bid_share' ? outcome : null;
  const traded = asset.assetKind === 'player';
  const plus = outcome.kind === 'bid_share' ? leftovers.get(asset.assetId) : undefined;
  return {
    id,
    pick: traded ? null : asset.label,
    player: traded ? asset.label : (holder?.playerName ?? null),
    pav: known(asset),
    share: outcome.kind === 'bid_share',
    unused: outcome.kind === 'not_used',
    at: holder && holder.clubId !== asset.toClubId ? holder.clubName : null,
    ...(plus && plus.length > 0 ? { plus } : {}),
  };
}

/** Each trade after every trade that passed it a pick, else in the order given. */
function inLinkOrder(ids: readonly string[], links: readonly AflTradeClubPageLink[]): string[] {
  const placed: string[] = [];
  const left = [...ids];
  while (left.length > 0) {
    const ready = left.findIndex(
      (id) => !links.some(({ from, to }) => to === id && left.includes(from))
    );
    placed.push(...left.splice(Math.max(ready, 0), 1));
  }
  return placed;
}

/** `sharedIndex` is over the same `lines` and `names`, for a caller building several clubs or stories. */
export function buildAflTradeClubPage(
  lines: AflTradeStoryLines,
  clubId: string,
  names: AflTradeStoryNames,
  leftovers: AflTradeClubPageLeftovers = new Map(),
  sharedIndex?: AflTradeStoryIndex
): AflTradeClubPage {
  const { chains, standalone } = buildAflTradeClubChains(lines, clubId, names);
  const index = sharedIndex ?? new AflTradeStoryIndex(lines, names);
  const legs = (trade: AflTradeStructureTrade, side: 'receivingClubId' | 'sendingClubId') =>
    trade.legs
      .filter((leg) => leg[side] === clubId)
      .map((leg): AflTradeStoryHopRef => ({ trade, leg }));
  const ids = new Map<string, string>();
  const shortId = (transferId: string) => {
    if (!ids.has(transferId)) ids.set(transferId, `a${ids.size}`);
    return ids.get(transferId)!;
  };
  const assets = (refs: readonly AflTradeStoryHopRef[]) =>
    refs
      .map((ref) => {
        const { sendingClubId, receivingClubId, transferId } = ref.leg;
        const other = receivingClubId === clubId ? sendingClubId : receivingClubId;
        return {
          ...pageAsset(index.resolve(ref), shortId(transferId), leftovers),
          ...(ref.trade.clubs.length > 2 ? { other: index.club(other).clubName } : {}),
        };
      })
      .sort(byValue);

  const trades = [...chains.flatMap(({ trades: rows }) => rows), ...standalone].map(
    (row): AflTradeClubPageTrade => {
      const trade = index.trade(row.tradeId);
      const got = legs(trade, 'receivingClubId');
      const gave = legs(trade, 'sendingClubId');
      const total = (refs: readonly AflTradeStoryHopRef[]) =>
        refs.reduce((sum, ref) => sum + (known(index.resolve(ref)) ?? 0), 0);
      return {
        id: row.tradeId,
        year: row.year,
        net: row.net,
        provisional: row.provisional,
        projected: row.projected,
        early: [...index.nets(row.tradeId).clubs.values()].some(({ now }) => now.pendingCount > 0),
        clubs: trade.clubs
          .filter((club) => club.clubId !== clubId)
          .map((club) => ({
            name: index.club(club.clubId).clubName,
            net:
              total(got.filter(({ leg }) => leg.sendingClubId === club.clubId)) -
              total(gave.filter(({ leg }) => leg.receivingClubId === club.clubId)),
          })),
        got: assets(got),
        gave: assets(gave),
      };
    }
  );

  const pageChain = (chain: AflTradeClubChain): AflTradeClubPageChain => {
    const tradeIds = chain.trades.map(({ tradeId }) => tradeId);
    const links = new Map<string, { from: string; to: string; got: string[]; gave: string[] }>();
    const held = new Map<string, { asset: AflTradeStoryAsset; count: number }>();
    for (const id of tradeIds) {
      const trade = index.trade(id);
      for (const ref of legs(trade, 'receivingClubId')) {
        const next = index.nextHop(ref);
        if (!next || !tradeIds.includes(next.trade.transactionId)) continue;
        const to = next.trade.transactionId;
        const link = links.get(`${id}|${to}`) ?? { from: id, to, got: [], gave: [] };
        link.got.push(shortId(ref.leg.transferId));
        link.gave.push(shortId(next.leg.transferId));
        links.set(`${id}|${to}`, link);
      }
      for (const [side, step] of [
        ['receivingClubId', 1],
        ['sendingClubId', -1],
      ] as const)
        for (const ref of legs(trade, side)) {
          const asset = index.resolve(ref);
          const count = (held.get(asset.assetKey)?.count ?? 0) + step;
          held.set(asset.assetKey, { asset, count });
        }
    }
    const left = (sign: 1 | -1) =>
      [...held.values()]
        .filter(({ count }) => Math.sign(count) === sign)
        .map(({ asset }) => pageAsset(asset, shortId(asset.transferId), leftovers))
        .sort(byValue);
    const [got, gave] = [left(1), left(-1)];
    const worth = (kept: readonly AflTradeClubPageAsset[]) =>
      kept.reduce((sum, { pav }) => sum + (pav ?? 0), 0);
    return {
      tradeIds: inLinkOrder(tradeIds, [...links.values()]),
      links: [...links.values()],
      net: chain.net,
      got,
      gave,
      redated: Number((chain.net - (worth(got) - worth(gave))).toFixed(1)) || 0,
    };
  };

  return { trades, chains: chains.map(pageChain) };
}
