import { describe, expect, it } from 'vitest';

import { createAflTradeContentAddress } from '@/server/aflTradeIntelligence/artifacts/contentAddress';
import { sealAflTradeStoryBundle } from '@/server/aflTradeIntelligence/development/tradeStoryBundle';
import { updateAflTradeStoryBundlePickValues } from '@/server/aflTradeIntelligence/development/tradeStoryBundlePickValues';
import {
  samplePoints as at,
  sealAflTradeStorySample,
} from '@/server/aflTradeIntelligence/development/tradeStorySampleLines';
import type { AflTradeValueLineAsset } from '@/server/aflTradeIntelligence/valuation/valueLineContracts';
import { finishAflTradePickValues } from '@/server/aflTradeIntelligence/valuation/valueLineFuturePicks';
import {
  aflTradePickUseChance,
  fitAflTradePickUse,
} from '@/server/aflTradeIntelligence/valuation/valueLinePickUse';

/** Slots 1 to 90 twice over: all used to pick 45, then fewer and fewer. */
const observed = Array.from({ length: 180 }, (_, index) => {
  const selectionNumber = 1 + (index % 90);
  const late = Math.max(0, selectionNumber - 45);
  return { selectionNumber, used: (index * 7) % 45 >= late };
});

describe('fitAflTradePickUse', () => {
  it('gives an early pick its full value and a late one the share of its kind that are used', () => {
    const fit = fitAflTradePickUse(observed)!;
    expect(fit).toMatchObject({ picks: 180, lapsed: observed.filter(({ used }) => !used).length });
    expect(aflTradePickUseChance(fit, 10)).toBeGreaterThan(0.99);
    expect(aflTradePickUseChance(fit, 65)).toBeLessThan(aflTradePickUseChance(fit, 55));
    // Held flat from pick 70, where few picks are traded.
    expect(aflTradePickUseChance(fit, 85)).toBe(aflTradePickUseChance(fit, 70));
    // Maximum likelihood with an intercept: the chances sum to the picks that were used.
    const expected = observed.reduce(
      (sum, { selectionNumber }) => sum + aflTradePickUseChance(fit, selectionNumber),
      0
    );
    expect(expected).toBeCloseTo(fit.picks - fit.lapsed, 3);
  });

  it('says nothing from too few picks, or from picks that were all used', () => {
    expect(fitAflTradePickUse(observed.slice(0, 99))).toBeNull();
    expect(fitAflTradePickUse(observed.map((pick) => ({ ...pick, used: true })))).toBeNull();
  });

  it('refuses picks that say a later pick is likelier to be used', () => {
    expect(() =>
      fitAflTradePickUse(
        observed.map(({ selectionNumber, used }) => ({
          selectionNumber: 91 - selectionNumber,
          used,
        }))
      )
    ).toThrow('likelier');
  });
});

const curve = (slot: number) => 200 - 2 * slot;
const stated = (selectionNumber: number) => ({
  selectionNumber,
  source: 'stated_at_trade' as const,
});

/** One 2025 trade sends every observed pick from A to B, and a 2028 pick with no slot back. */
function bundle(waiting: readonly string[] = ['f']) {
  const picks = observed.map(({ selectionNumber, used }, index) => {
    const assetKey = `pick|p${index}`;
    const asset: AflTradeValueLineAsset = {
      assetKey,
      kind: 'pick',
      basis: used ? 'pick_selected' : 'pick_not_used',
      pickId: `p${index}`,
      playerId: used ? `player${index}` : null,
      clubId: used ? 'b' : null,
      draftYear: 2025,
      share: null,
      points: [used ? at.stint(at.seasonEnd(2026), 30) : at.notUsed(at.seasonEnd(2026))],
    };
    return {
      asset,
      atTrade: at.pick(at.trade(2025), stated(selectionNumber), curve(selectionNumber)),
    };
  });
  const future = waiting.map((pickId): AflTradeValueLineAsset => ({
    assetKey: `pick|${pickId}`,
    kind: 'pick',
    basis: 'pick_future',
    pickId,
    playerId: null,
    clubId: null,
    draftYear: 2028,
    share: null,
    points: [at.pending(at.seasonEnd(2026), 'slot_unknown')],
  }));
  const leg = (transferId: string, assetKey: string, from: string, to: string) => ({
    transferId,
    assetKind: 'pick' as const,
    assetKey,
    sendingClubId: from,
    receivingClubId: to,
  });
  const { structure, valueLines } = sealAflTradeStorySample({
    throughSeason: 2026,
    assets: [...picks.map(({ asset }) => asset), ...future],
    trades: [
      {
        transactionId: 't1',
        tradeYear: 2025,
        legs: [
          ...picks.map(({ asset, atTrade }, index) => ({
            ...leg(`x${String(index).padStart(3, '0')}`, asset.assetKey, 'a', 'b'),
            atTrade,
          })),
          ...waiting.map((pickId) => ({
            ...leg(pickId, `pick|${pickId}`, 'b', 'a'),
            atTrade: at.pending(at.trade(2025), 'slot_unknown'),
          })),
        ],
      },
    ],
  });
  return sealAflTradeStoryBundle({
    schemaVersion: 'afl-trade-story-bundle/v1',
    environment: 'non_production',
    structure,
    valueLines,
    names: { clubs: [], players: [], labels: waiting.map((id) => [id, '2028 round 4 (Carlton)']) },
    bidMatches: [],
    publicationEligible: false,
    publicationProhibited: true,
  });
}

/** Four rounds of 18; the waiting pick's slot, 70, is in the last. */
const order = {
  orderYear: 2026,
  rounds: [1, 19, 37, 55].map((first) => Array.from({ length: 18 }, (_, index) => first + index)),
};

describe('updateAflTradeStoryBundlePickValues', () => {
  const slots = new Map([['2028 round 4 (Carlton)', 70]]);
  const update = (value: unknown, given = slots) =>
    updateAflTradeStoryBundlePickValues(value, given, order);

  it('values a waiting pick two drafts out mostly at its round, and settles the trade', () => {
    const before = bundle();
    const { assets, trades, inputs, summary } = update(before).content.valueLines.content;
    const worth = (slot: number) => curve(slot) * aflTradePickUseChance(inputs.pickUse!, slot);
    expect(inputs.pickUse).toEqual(fitAflTradePickUse(observed));
    expect(inputs.futurePicks).toEqual({ ...order, finishShares: [0.55, 0.35, 0.25] });
    const average = order.rounds[3]!.reduce((sum, slot) => sum + worth(slot), 0) / 18;
    const waiting = 0.35 * worth(70) + 0.65 * average;
    const point = assets.find(({ assetKey }) => assetKey === 'pick|f')!.points[0]!;
    expect(point).toMatchObject({
      state: 'pick',
      slot: { selectionNumber: 70, source: 'order_proxy' },
      pending: null,
    });
    expect(point.value).toBeCloseTo(waiting, 5);
    expect(point.expectedRemaining).toBe(point.value);
    const [trade] = trades;
    const net = (clubId: string) => trade!.clubs.find((club) => club.clubId === clubId)!;
    const used = observed.filter((pick) => pick.used).length;
    expect(net('b').points.at(-1)!.net).toBeCloseTo(30 * used - waiting, 4);
    expect(net('a').points.at(-1)!).toMatchObject({ provisional: false, pending: [] });
    expect(net('b').atTrade.net).toBeCloseTo(
      observed.reduce((sum, { selectionNumber }) => sum + worth(selectionNumber), 0) - waiting,
      3
    );
    expect(summary).toMatchObject({ provisionalTrades: 0, pendingAtLastCheckpoint: 0 });
    // From the draft on nothing moves: a used pick is its player and a lapsed one is 0.
    const later = (content: typeof before.content) =>
      content.valueLines.content.assets.filter(({ basis }) => basis !== 'pick_future');
    expect(assets.filter(({ basis }) => basis !== 'pick_future')).toEqual(later(before.content));
  });

  it('refuses to discount twice, and any slot that is missing, unwanted or off the curve', () => {
    const once = update(bundle());
    expect(() => update(once)).toThrow('already counts');
    expect(() => update(bundle(), new Map())).toThrow('No slot');
    expect(() => update(bundle(), new Map([...slots, ['2029 round 1', 3]]))).toThrow(
      'No pick waits'
    );
    expect(() => update(bundle(), new Map([['2028 round 4 (Carlton)', 91]]))).toThrow(
      'no pick at 91'
    );
    expect(() => update(bundle(['f', 'g']))).toThrow('one label');
    const { bundleId: _id, content } = bundle();
    const lines = { ...content.valueLines.content, rules: { atTradeView: 'other' } as never };
    const other = sealAflTradeStoryBundle({
      ...content,
      valueLines: {
        valueLinesId: createAflTradeContentAddress('value-lines', lines),
        content: lines,
      },
    });
    expect(() => update(other)).toThrow('other rules');
  });
});

describe('finishAflTradePickValues', () => {
  const held = { orderYear: 2025, rounds: order.rounds };
  const lines = () => {
    const { content } = bundle().content.valueLines;
    return {
      ...content,
      trades: content.trades.map((trade) => ({
        ...trade,
        legs: trade.legs.map((leg) =>
          leg.assetKey === 'pick|f'
            ? {
                ...leg,
                atTrade: at.pick(
                  leg.atTrade.checkpoint,
                  { selectionNumber: 70, source: 'order_proxy' as const },
                  curve(70)
                ),
              }
            : leg
        ),
      })),
    };
  };
  const valueOf = (orderYear: number) =>
    finishAflTradePickValues(lines(), { ...held, orderYear }, curve).trades[0]!.legs.find(
      ({ assetKey }) => assetKey === 'pick|f'
    )!.atTrade.value!;

  it('leans on the latest finish less the further off the draft is, then no less', () => {
    const use = fitAflTradePickUse(observed)!;
    const worth = (slot: number) => curve(slot) * aflTradePickUseChance(use, slot);
    const average = order.rounds[3]!.reduce((sum, slot) => sum + worth(slot), 0) / 18;
    for (const [orderYear, share] of [
      [2027, 0.55],
      [2026, 0.35],
      [2025, 0.25],
      [2024, 0.25],
    ] as const)
      expect(valueOf(orderYear)).toBeCloseTo(share * worth(70) + (1 - share) * average, 5);
  });

  it('refuses an order that is missing, too late, or without the slot', () => {
    expect(() => finishAflTradePickValues(lines(), null, curve)).toThrow('not given');
    expect(() => valueOf(2028)).toThrow('not from a draft after');
    expect(() =>
      finishAflTradePickValues(lines(), { orderYear: 2026, rounds: [[1, 2]] }, curve)
    ).toThrow("no club's own pick");
    expect(() =>
      finishAflTradePickValues(lines(), { orderYear: 2026, rounds: [[70, 71]] }, curve)
    ).toThrow('gives 2 clubs a pick');
  });
});
