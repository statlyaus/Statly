import { createAflTradeContentAddress } from '../artifacts/contentAddress';
import { aflTradeAssetLedgerLeftoverParts } from '../valuation/assetLedgerBidLeftovers';
import {
  AFL_TRADE_VALUE_LINE_RULES,
  type AflTradeValueLineAsset,
  type AflTradeValueLinePoint,
  type AflTradeValueLinesContent,
} from '../valuation/valueLineContracts';
import { aflTradeTradedOnPoint, aflTradeTradedOnYears } from '../valuation/valueLineTradedOn';
import { aflTradeValueLineNetPoint, aflTradeValueLinesSummary } from '../valuation/valueLines';
import {
  sealAflTradeStoryBundle,
  verifyAflTradeStoryBundle,
  type AflTradeStoryBundle,
} from './tradeStoryBundle';

/**
 * Applies the traded-on rule (`valueLineTradedOn.ts`) to a sealed bundle computed before it. A stint's
 * point already splits what the player produced from what he was expected to add, so closing it needs
 * no database, fit or games: the lines, legs and nets come out as the calculator now computes them.
 * Refuses a bid whose leftover pick shares a point with a player traded on, because one sum cannot be
 * split back into two players; that bundle needs the value lines computed again.
 */

/** The year the club got the player its line counts, or null for a line that follows no player. */
function gotYear(asset: AflTradeValueLineAsset): number | null {
  if (asset.playerId === null || asset.clubId === null) return null;
  if (asset.basis === 'traded_player') return Number(asset.assetKey.split('|').at(-1)) - 1;
  return asset.basis === 'pick_selected' || asset.basis === 'pick_matched_bid_share'
    ? asset.draftYear
    : null;
}

export function closeAflTradeStoryBundleTradedOnStints(value: unknown): AflTradeStoryBundle {
  const bundle = verifyAflTradeStoryBundle(value);
  const { valueLines, bidMatches } = bundle.content;
  const lines = valueLines.content;
  const byKey = new Map(lines.assets.map((asset) => [asset.assetKey, asset]));
  const tradedOn = aflTradeTradedOnYears(
    lines.trades.flatMap(({ tradeYear, legs }) =>
      legs.flatMap(({ assetKey, sendingClubId }) => {
        const asset = byKey.get(assetKey)!;
        return asset.kind === 'player' && asset.playerId !== null
          ? [{ playerId: asset.playerId, fromClubId: sendingClubId, tradeYear }]
          : [];
      })
    )
  );

  const matches = bidMatches.map(({ match }) => match);
  for (const match of matches) {
    const parts = aflTradeAssetLedgerLeftoverParts(matches, match);
    if (parts.length === 0 || match.nominee === null || match.clubId === null) continue;
    const players = [
      { playerId: match.nominee.playerId, clubId: match.clubId, year: match.draftYear },
      ...parts.map((part) => ({
        playerId: part.playerId,
        clubId: part.firstStint.clubId,
        year: part.draftYear,
      })),
    ];
    for (const { playerId, clubId, year } of players)
      if (tradedOn(playerId, clubId, year) !== null)
        throw new Error(
          `Bid ${match.bidMatchId} has a leftover pick and ${playerId} was traded on: compute the value lines again.`
        );
  }

  const close = (assetKey: string, point: AflTradeValueLinePoint): AflTradeValueLinePoint => {
    const asset = byKey.get(assetKey)!;
    const got = gotYear(asset);
    return got === null
      ? point
      : aflTradeTradedOnPoint(
          point,
          point.checkpoint.season,
          got,
          tradedOn(asset.playerId!, asset.clubId!, got)
        );
  };
  const assets = lines.assets.map((asset) => ({
    ...asset,
    points: asset.points.map((point) => close(asset.assetKey, point)),
  }));
  const trades = lines.trades.map((trade) => {
    const legs = trade.legs.map((leg) => ({
      ...leg,
      atTrade: close(leg.assetKey, leg.atTrade),
      points: leg.points.map((point) => close(leg.assetKey, point)),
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
  });
  const content: AflTradeValueLinesContent = {
    ...lines,
    rules: AFL_TRADE_VALUE_LINE_RULES,
    assets,
    trades,
    summary: aflTradeValueLinesSummary(assets, trades, lines.inputs.throughSeason),
  };
  return sealAflTradeStoryBundle({
    ...bundle.content,
    valueLines: { valueLinesId: createAflTradeContentAddress('value-lines', content), content },
  });
}
