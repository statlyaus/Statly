import type { AflTradeStructure } from '../valuation/tradeStructureContracts';
import {
  aflTradeValueLineProjected,
  type AflTradeValueLines,
} from '../valuation/valueLineContracts';

/**
 * One club's line in the trade list: its net on this trade at the trade's latest checkpoint, whether
 * that net is still provisional or a projection, and what it received. Read straight from the sealed value lines and
 * structure, so the list of every trade does not build every trade's full story.
 */
export interface AflTradeStoryListResult {
  readonly clubId: string;
  readonly clubName: string;
  readonly net: number;
  /** A value is not in yet, so the net will change. */
  readonly provisional: boolean;
  /** No season has been played since the trade, so the net is a projection. */
  readonly projected: boolean;
  readonly received: readonly string[];
  /** What each received asset is worth to the club at the latest checkpoint, in `received`'s order; null while pending. */
  readonly receivedValues: readonly (number | null)[];
  /** The club's net at the trade (`season` null), then at each season end since: the shape of the deal. */
  readonly line: readonly AflTradeStoryListLinePoint[];
}

export interface AflTradeStoryListLinePoint {
  readonly season: number | null;
  readonly net: number;
  /** Set while a value was not in yet at that point, so its net says nothing about who was ahead. */
  readonly pending?: true;
}

export interface AflTradeStoryListNames {
  readonly clubs: ReadonlyMap<string, string>;
  readonly players: ReadonlyMap<string, string>;
  readonly labels: ReadonlyMap<string, string>;
}

/** A line point, marked only when part of its net is missing so the list stays small. */
const linePoint = (
  season: number | null,
  {
    net,
    provisional,
    pending,
  }: AflTradeValueLines['content']['trades'][number]['clubs'][number]['atTrade']
): AflTradeStoryListLinePoint => ({
  season,
  net,
  ...(provisional || pending.length > 0 ? { pending: true as const } : {}),
});

/** Every trade's results by transaction id. A leg with no name anywhere fails, as the story does. */
export function aflTradeStoryListResults(
  structure: AflTradeStructure,
  valueLines: AflTradeValueLines,
  names: AflTradeStoryListNames
): ReadonlyMap<string, readonly AflTradeStoryListResult[]> {
  const valued = new Map(
    valueLines.content.trades.map((trade) => [trade.transactionId, trade] as const)
  );
  // A player leg is named by its asset's player, as on the trade's own page.
  const playerIds = new Map(
    valueLines.content.assets.map((asset) => [asset.assetKey, asset.playerId] as const)
  );
  return new Map(
    structure.content.trades.map((trade) => {
      const lines = valued.get(trade.transactionId);
      if (!lines) throw new Error(`The value lines have no trade ${trade.transactionId}.`);
      const assetKeys = new Map(lines.legs.map((leg) => [leg.transferId, leg.assetKey] as const));
      const valuedLegs = new Map(lines.legs.map((leg) => [leg.transferId, leg] as const));
      const label = (transferId: string): string => {
        const playerId = playerIds.get(assetKeys.get(transferId) ?? '');
        const name =
          names.labels.get(transferId) ?? (playerId ? names.players.get(playerId) : undefined);
        if (name === undefined) throw new Error(`The trade list has no label for ${transferId}.`);
        return name;
      };
      const results = lines.clubs.map((club): AflTradeStoryListResult => {
        const latest = club.points.at(-1) ?? club.atTrade;
        const receivedLegs = trade.legs.filter((leg) => leg.receivingClubId === club.clubId);
        // A value line's points line up with each club's, so its latest value sits at the club's last index.
        const legValue = (transferId: string) => {
          const line = valuedLegs.get(transferId);
          if (!line) return null;
          return (
            (club.points.length === 0 ? line.atTrade : line.points[club.points.length - 1])
              ?.value ?? null
          );
        };
        return {
          clubId: club.clubId,
          clubName: names.clubs.get(club.clubId) ?? club.clubId,
          net: latest.net,
          provisional: latest.provisional || latest.pending.length > 0,
          projected: aflTradeValueLineProjected(club.points),
          received: receivedLegs.map((leg) => label(leg.transferId)),
          receivedValues: receivedLegs.map((leg) => legValue(leg.transferId)),
          line: [
            linePoint(null, club.atTrade),
            ...club.points
              .filter(({ checkpoint }) => checkpoint.kind === 'season_end')
              .map((point) => linePoint(point.checkpoint.season, point)),
          ],
        };
      });
      return [trade.transactionId, results] as const;
    })
  );
}
