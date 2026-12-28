import type { AflTradeValueLinePickUse, AflTradeValueLinesContent } from './valueLineContracts';
import { changeAflTradeValueLinePoints } from './valueLineNets';

/**
 * The chance a pick is used (owner, 2026-12-28). The pick curve is fitted on selections that were
 * made, so `V(slot)` is what a pick is worth once somebody is taken with it. Late picks often lapse:
 * before its draft a pick is therefore worth `V(slot)` times the chance that a pick at that number is
 * used. Nothing changes from the draft on, when the pick is a player, a share of one, or 0.
 */

export interface AflTradePickUseObservation {
  readonly selectionNumber: number;
  readonly used: boolean;
}

/** Fewer picks than this, or none that lapsed, say nothing: the slot value stands undiscounted. */
export const AFL_TRADE_PICK_USE_MINIMUM_PICKS = 100;

const CENTRE = 60;
const SCALE = 10;
/**
 * Past this the traded picks are few and no likelier to lapse, so the chance is held flat. On drafts left
 * out of the fit this beat letting it fall on towards 0 (log loss 0.526 against 0.542, picks 46 on).
 */
const FLAT_FROM = 70;
const round = (value: number) => Math.round(value * 1e6) / 1e6;
const scaled = (selectionNumber: number) => (Math.min(selectionNumber, FLAT_FROM) - CENTRE) / SCALE;

export const aflTradePickUseChance = (
  { intercept, slope }: Pick<AflTradeValueLinePickUse, 'intercept' | 'slope'>,
  selectionNumber: number
) => 1 / (1 + Math.exp(-(intercept + slope * scaled(selectionNumber))));

/** Fits the chance by maximum likelihood (Newton's method), or null when the picks cannot say. */
export function fitAflTradePickUse(
  observations: readonly AflTradePickUseObservation[]
): AflTradeValueLinePickUse | null {
  const lapsed = observations.filter(({ used }) => !used).length;
  if (observations.length < AFL_TRADE_PICK_USE_MINIMUM_PICKS || lapsed === 0) return null;
  let intercept = 0;
  let slope = 0;
  for (let step = 0; step < 100; step++) {
    let [g0, g1, h00, h01, h11] = [0, 0, 0, 0, 0];
    for (const { selectionNumber, used } of observations) {
      const x = scaled(selectionNumber);
      const chance = aflTradePickUseChance({ intercept, slope }, selectionNumber);
      const miss = (used ? 1 : 0) - chance;
      const weight = chance * (1 - chance);
      g0 += miss;
      g1 += miss * x;
      h00 += weight;
      h01 += weight * x;
      h11 += weight * x * x;
    }
    const determinant = h00 * h11 - h01 * h01;
    const moveIntercept = (h11 * g0 - h01 * g1) / determinant;
    const moveSlope = (h00 * g1 - h01 * g0) / determinant;
    intercept += moveIntercept;
    slope += moveSlope;
    if (!Number.isFinite(intercept) || !Number.isFinite(slope)) break;
    if (Math.abs(moveIntercept) + Math.abs(moveSlope) < 1e-9) {
      if (slope >= 0)
        throw new Error('A later pick came out likelier to be used; check the picks.');
      return {
        intercept: round(intercept),
        slope: round(slope),
        picks: observations.length,
        lapsed,
      };
    }
  }
  throw new Error('The chance a pick is used did not converge; check the picks.');
}

/** Each traded pick whose fate is known, at the slot of its last trade before its draft. */
export function aflTradePickUseObservations({
  assets,
  trades,
}: Pick<AflTradeValueLinesContent, 'assets' | 'trades'>): AflTradePickUseObservation[] {
  const held = new Map<string, number>();
  // Trades are sorted by year, then id, so the last one read is the pick's latest hop.
  for (const { legs } of trades)
    for (const { assetKey, atTrade } of legs)
      if (atTrade.state === 'pick' && atTrade.slot)
        held.set(assetKey, atTrade.slot.selectionNumber);
  return assets.flatMap(({ assetKey, basis }): AflTradePickUseObservation[] => {
    const selectionNumber = held.get(assetKey);
    if (selectionNumber === undefined) return [];
    if (basis === 'pick_not_used') return [{ selectionNumber, used: false }];
    return basis === 'pick_selected' || basis === 'pick_matched_bid_share'
      ? [{ selectionNumber, used: true }]
      : [];
  });
}

/**
 * Value lines with every pick point before its draft discounted by its chance of being used, and the
 * nets that count them. The calculator ends with this, and a bundle computed before the rule is
 * brought up to it by the same call, so the two cannot differ.
 */
export function discountAflTradeUnusedPicks(
  content: AflTradeValueLinesContent
): AflTradeValueLinesContent {
  if (content.inputs.pickUse !== undefined)
    throw new Error('These value lines already count the chance that a pick is used.');
  const pickUse = fitAflTradePickUse(aflTradePickUseObservations(content));
  const inputs = { ...content.inputs, pickUse };
  if (pickUse === null) return { ...content, inputs };
  const lines = changeAflTradeValueLinePoints(content, (_assetKey, point) => {
    if (point.state !== 'pick' || point.value === null || point.slot === null) return point;
    const value = round(point.value * aflTradePickUseChance(pickUse, point.slot.selectionNumber));
    return { ...point, value, expectedRemaining: value };
  });
  return { ...content, inputs, ...lines };
}
