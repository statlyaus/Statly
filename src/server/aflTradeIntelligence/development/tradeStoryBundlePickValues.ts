import {
  canonicalizeAflTradeJson,
  createAflTradeContentAddress,
} from '../artifacts/contentAddress';
import {
  AFL_TRADE_VALUE_LINE_RULES,
  AFL_TRADE_VALUE_LINES_LIMITATION,
  type AflTradeValueLinePoint,
  type AflTradeValueLinesContent,
} from '../valuation/valueLineContracts';
import type { AflTradePickOrderRounds } from '../valuation/pickSlots';
import { finishAflTradePickValues } from '../valuation/valueLineFuturePicks';
import { changeAflTradeValueLinePoints } from '../valuation/valueLineNets';
import { aflTradeValueLinesSummary } from '../valuation/valueLines';
import {
  sealAflTradeStoryBundle,
  verifyAflTradeStoryBundle,
  type AflTradeStoryBundle,
} from './tradeStoryBundle';

/**
 * Brings a sealed bundle's picks up to the rules of 2026-12-28 with no database: a pick whose draft
 * has no order yet takes its club's slot in the latest order, averaged with its round, and every pick
 * before its draft counts the chance that it is never used. `futureSlots` gives a slot to each pick
 * that waits for one, by the pick's name as the bundle labels it, and `order` the whole order's slots.
 * Each slot's curve value is read from a pick the bundle holds at that slot.
 */
export function updateAflTradeStoryBundlePickValues(
  value: unknown,
  futureSlots: ReadonlyMap<string, number>,
  order: AflTradePickOrderRounds
): AflTradeStoryBundle {
  const bundle = verifyAflTradeStoryBundle(value);
  const lines = bundle.content.valueLines.content;
  if (lines.inputs.pickUse !== undefined)
    throw new Error('The bundle already counts the chance that a pick is used.');
  if (
    canonicalizeAflTradeJson(lines.rules) !== canonicalizeAflTradeJson(AFL_TRADE_VALUE_LINE_RULES)
  )
    throw new Error('The bundle was computed under other rules. Compute its value lines again.');

  const labels = new Map(bundle.content.names.labels);
  const legs = lines.trades.flatMap((trade) => trade.legs);
  const curve = new Map<number, number>();
  for (const { atTrade, points } of legs)
    for (const point of [atTrade, ...points])
      if (point.state === 'pick' && point.slot && point.value !== null)
        curve.set(point.slot.selectionNumber, point.value);

  const future = new Set(
    lines.assets.filter(({ basis }) => basis === 'pick_future').map(({ assetKey }) => assetKey)
  );
  const slots = new Map<string, { label: string; selectionNumber: number; value: number }>();
  for (const { assetKey, transferId, atTrade } of legs) {
    if (!future.has(assetKey) || atTrade.pending !== 'slot_unknown') continue;
    const label = labels.get(transferId) ?? transferId;
    const selectionNumber = futureSlots.get(label);
    if (selectionNumber === undefined) throw new Error(`No slot was given for ${label}.`);
    const slotValue = curve.get(selectionNumber);
    if (slotValue === undefined)
      throw new Error(`The bundle holds no pick at ${selectionNumber}, the slot of ${label}.`);
    const earlier = slots.get(assetKey);
    if (earlier && earlier.selectionNumber !== selectionNumber)
      throw new Error(`${label} and ${earlier.label} are one pick with two slots.`);
    slots.set(assetKey, { label, selectionNumber, value: slotValue });
  }
  const placed = new Set([...slots.values()].map(({ label }) => label));
  if (placed.size !== slots.size)
    throw new Error('Two waiting picks have one label, so a slot cannot say which it means.');
  const unknown = [...futureSlots.keys()].filter((label) => !placed.has(label));
  if (unknown.length > 0) throw new Error(`No pick waits for a slot: ${unknown.join(', ')}.`);

  const place = (assetKey: string, point: AflTradeValueLinePoint): AflTradeValueLinePoint => {
    const slot = slots.get(assetKey);
    if (slot === undefined || point.pending !== 'slot_unknown') return point;
    return {
      ...point,
      state: 'pick',
      value: slot.value,
      produced: 0,
      expectedRemaining: slot.value,
      slot: { selectionNumber: slot.selectionNumber, source: 'order_proxy' },
      pending: null,
    };
  };
  const curveAt = (slot: number) => {
    const slotValue = curve.get(slot);
    if (slotValue === undefined) throw new Error(`The bundle holds no pick at ${slot}.`);
    return slotValue;
  };
  const finished = finishAflTradePickValues(
    { ...lines, ...changeAflTradeValueLinePoints(lines, place) },
    order,
    curveAt
  );
  const content: AflTradeValueLinesContent = {
    ...finished,
    limitation: AFL_TRADE_VALUE_LINES_LIMITATION,
    summary: aflTradeValueLinesSummary(
      finished.assets,
      finished.trades,
      lines.inputs.throughSeason
    ),
  };
  return sealAflTradeStoryBundle({
    ...bundle.content,
    valueLines: { valueLinesId: createAflTradeContentAddress('value-lines', content), content },
  });
}
