import type {
  AflTradeValueLineCheckpoint,
  AflTradeValueLineNetPoint,
  AflTradeValueLinePoint,
  AflTradeValueLinesContent,
  AflTradeValueLineTradeLeg,
} from './valueLineContracts';

const round = (value: number) => {
  const rounded = Math.round(value * 1e6) / 1e6;
  return Object.is(rounded, -0) ? 0 : rounded;
};

/** A club's net at one checkpoint: known values received minus given, pending legs listed. */
export function aflTradeValueLineNetPoint(
  checkpoint: AflTradeValueLineCheckpoint,
  clubId: string,
  legs: readonly { leg: AflTradeValueLineTradeLeg; point: AflTradeValueLinePoint }[]
): AflTradeValueLineNetPoint {
  let net = 0;
  const pendingLegs: AflTradeValueLineNetPoint['pending'][number][] = [];
  for (const { leg, point } of legs) {
    const sign = (leg.receivingClubId === clubId ? 1 : 0) - (leg.sendingClubId === clubId ? 1 : 0);
    if (sign === 0) continue;
    if (point.value === null)
      pendingLegs.push({
        assetKey: leg.assetKey,
        direction: sign > 0 ? 'received' : 'given',
        reason: point.pending ?? 'unavailable',
      });
    else net += sign * point.value;
  }
  return { checkpoint, net: round(net), provisional: pendingLegs.length > 0, pending: pendingLegs };
}

/**
 * The same lines with every point passed through `change`, and each trade's nets counted again from
 * its changed legs, so no net can disagree with the points it sums.
 */
export function changeAflTradeValueLinePoints(
  { assets, trades }: Pick<AflTradeValueLinesContent, 'assets' | 'trades'>,
  change: (assetKey: string, point: AflTradeValueLinePoint) => AflTradeValueLinePoint
): Pick<AflTradeValueLinesContent, 'assets' | 'trades'> {
  return {
    assets: assets.map((asset) => ({
      ...asset,
      points: asset.points.map((point) => change(asset.assetKey, point)),
    })),
    trades: trades.map((trade) => {
      const legs = trade.legs.map((leg) => ({
        ...leg,
        atTrade: change(leg.assetKey, leg.atTrade),
        points: leg.points.map((point) => change(leg.assetKey, point)),
      }));
      return {
        ...trade,
        legs,
        clubs: trade.clubs.map((club) => ({
          ...club,
          atTrade: aflTradeValueLineNetPoint(
            club.atTrade.checkpoint,
            club.clubId,
            legs.map((leg) => ({ leg, point: leg.atTrade }))
          ),
          points: club.points.map(({ checkpoint }, at) =>
            aflTradeValueLineNetPoint(
              checkpoint,
              club.clubId,
              legs.map((leg) => ({ leg, point: leg.points[at]! }))
            )
          ),
        })),
      };
    }),
  };
}
