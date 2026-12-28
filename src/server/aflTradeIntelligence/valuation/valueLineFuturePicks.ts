import type { AflTradePickOrderRounds } from './pickSlots';
import type { AflTradeValueLinePoint, AflTradeValueLinesContent } from './valueLineContracts';
import { changeAflTradeValueLinePoints } from './valueLineNets';
import { aflTradePickUseChance, discountAflTradeUnusedPicks } from './valueLinePickUse';

/**
 * How far a club's finish says where it finishes later (owner, 2026-12-28: "Fix it first"). A pick of a
 * draft with no order yet borrows the slot its club held in the latest order (`order_proxy`). Clubs move
 * back towards the middle, so that slot counts for only part of the pick's value and the average pick of
 * its round for the rest.
 *
 * The share is the least-squares slope of a club's later pick value on its earlier one, over the
 * home-and-away ladders of 2012 to 2026 (api.squiggle.com.au). In round one that is 0.56 for a draft one
 * season after the order, 0.35 for two and 0.24 for three. It stays within 0.06 of the shares below in
 * rounds one to four, and for round one before and after 2018 and without 2020. A draft further off
 * takes the last share.
 */
export const AFL_TRADE_LATEST_FINISH_SHARES = [0.55, 0.35, 0.25] as const;

/** Fewer than this many clubs is part of a round, whose average would be of whoever it holds. */
const CLUBS = 18;
const round = (value: number) => Math.round(value * 1e6) / 1e6;
const isProxy = (point: AflTradeValueLinePoint) =>
  point.state === 'pick' && point.slot?.source === 'order_proxy';

/**
 * Value lines with their two corrections to the pick curve before a draft: the chance a pick is never
 * used, then the average of its round for a pick whose own order is not out. The calculator ends with
 * this, and a bundle computed before the rules is brought up to them by the same call, so the two
 * cannot differ. `curveAt` gives the undiscounted pick curve at a slot.
 */
export function finishAflTradePickValues(
  content: AflTradeValueLinesContent,
  order: AflTradePickOrderRounds | null,
  curveAt: (slot: number) => number
): AflTradeValueLinesContent {
  if (content.inputs.futurePicks !== undefined)
    throw new Error('These value lines already average the picks of later drafts.');
  const discounted = discountAflTradeUnusedPicks(content);
  const { pickUse } = discounted.inputs;
  if (!content.trades.some(({ legs }) => legs.some(({ atTrade }) => isProxy(atTrade))))
    return { ...discounted, inputs: { ...discounted.inputs, futurePicks: null } };
  if (order === null) throw new Error('A pick takes its slot from an order that was not given.');

  const worth = (slot: number) =>
    curveAt(slot) * (pickUse ? aflTradePickUseChance(pickUse, slot) : 1);
  const averages = new Map<readonly number[], number>();
  const averageOf = (slot: number) => {
    const slots = order.rounds.find((candidate) => candidate.includes(slot));
    if (!slots)
      throw new Error(`Pick ${slot} is no club's own pick in the ${order.orderYear} order.`);
    if (slots.length < CLUBS)
      throw new Error(
        `The ${order.orderYear} order gives ${slots.length} clubs a pick in the round of pick ${slot}, not ${CLUBS}.`
      );
    const known = averages.get(slots);
    if (known !== undefined) return known;
    const average = slots.reduce((sum, held) => sum + worth(held), 0) / slots.length;
    averages.set(slots, average);
    return average;
  };
  const draftYears = new Map(content.assets.map((asset) => [asset.assetKey, asset.draftYear]));
  const lines = changeAflTradeValueLinePoints(discounted, (assetKey, point) => {
    if (!isProxy(point) || point.value === null) return point;
    const seasons = (draftYears.get(assetKey) ?? 0) - order.orderYear;
    if (seasons < 1)
      throw new Error(`${assetKey} is not from a draft after the ${order.orderYear} order.`);
    const share =
      AFL_TRADE_LATEST_FINISH_SHARES[Math.min(seasons, AFL_TRADE_LATEST_FINISH_SHARES.length) - 1]!;
    const value = round(share * point.value + (1 - share) * averageOf(point.slot!.selectionNumber));
    return { ...point, value, expectedRemaining: value };
  });
  const futurePicks = {
    orderYear: order.orderYear,
    finishShares: AFL_TRADE_LATEST_FINISH_SHARES,
    rounds: order.rounds,
  };
  return { ...discounted, inputs: { ...discounted.inputs, futurePicks }, ...lines };
}
