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
 *
 * One point can sum two players: a bid's last spent pick carries its share of the nominee and the pick
 * its leftover points became. Another pick spent on the same bid carries the nominee alone, so its point
 * gives the nominee's part by the shares (to a few millionths of a PAV, from the stored rounding), and
 * the rest is the leftover player's. A bundle that cannot be split that way is refused: compute its
 * value lines again.
 */

const round = (value: number) => Math.round(value * 1e6) / 1e6;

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

  /** Each last spent pick that also carries a leftover pick, by its line's key. */
  const combined = new Map<string, (point: AflTradeValueLinePoint) => AflTradeValueLinePoint>();
  const matches = bidMatches.map(({ match }) => match);
  for (const match of matches) {
    const parts = aflTradeAssetLedgerLeftoverParts(matches, match);
    const leftover = match.pricing.status === 'shared' ? match.pricing.leftover : null;
    const last = match.spentPicks.find(
      ({ nativePickId }) => nativePickId === leftover?.spentNativePickId
    );
    if (parts.length === 0 || match.nominee === null || match.clubId === null || !last?.pickId)
      continue;
    const nomineeOn = tradedOn(match.nominee.playerId, match.clubId, match.draftYear);
    const leftoverOn = parts.map(({ playerId, firstStint, draftYear }) =>
      tradedOn(playerId, firstStint.clubId, draftYear)
    );
    if (nomineeOn === null && leftoverOn.every((year) => year === null)) continue;
    const refuse = (why: string): never => {
      throw new Error(`Bid ${match.bidMatchId}: ${why}. Compute the value lines again.`);
    };
    // The largest share divides the stored rounding least.
    const [nomineeOnly] = match.spentPicks
      .filter(({ use, share, pickId }) => use === 'full' && share && byKey.has(`pick|${pickId}`))
      .sort((left, right) => right.share! - left.share!);
    combined.set(`pick|${last.pickId}`, (point) => {
      const { season } = point.checkpoint;
      const ended = (year: number | null) => year !== null && year <= season;
      const leftoversEnded = leftoverOn.filter(ended).length;
      if (point.state !== 'open' || (!ended(nomineeOn) && leftoversEnded === 0)) return point;
      if (ended(nomineeOn) && leftoversEnded === parts.length)
        return { ...point, state: 'closed', value: point.produced, expectedRemaining: 0 };
      if (leftoversEnded > 0 && leftoversEnded < parts.length)
        return refuse('only some of its leftover players were traded on');
      const alone = byKey
        .get(`pick|${nomineeOnly?.pickId}`)
        ?.points.find(
          ({ checkpoint }) => checkpoint.kind === 'season_end' && checkpoint.season === season
        );
      if (!nomineeOnly?.share || last.share === null || alone?.expectedRemaining == null)
        return refuse('no other spent pick gives the nominee’s value alone');
      const nominee = (alone.expectedRemaining * last.share) / nomineeOnly.share;
      const expectedRemaining = round(
        ended(nomineeOn) ? point.expectedRemaining! - nominee : nominee
      );
      return { ...point, value: round(point.produced! + expectedRemaining), expectedRemaining };
    });
  }

  const close = (assetKey: string, point: AflTradeValueLinePoint): AflTradeValueLinePoint => {
    const split = combined.get(assetKey);
    if (split !== undefined) return split(point);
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
