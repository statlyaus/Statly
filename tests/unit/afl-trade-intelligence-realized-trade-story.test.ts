import { describe, expect, it } from 'vitest';

import {
  buildAflTradeStory,
  type AflTradeStory,
  type AflTradeStoryAsset,
  type AflTradeStoryNet,
} from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';
import { createAflTradeStructure } from '@/server/aflTradeIntelligence/valuation/tradeStructureContracts';

import {
  CLUB,
  TRADE,
  cameronChainLines,
  cameronChainNames,
} from '../fixtures/aflTradeStoryCameronChainFixture';

const story = (tradeId: string) =>
  buildAflTradeStory(cameronChainLines, tradeId, cameronChainNames);
const cameron = story(TRADE.cameron);

const netOf = <Net extends AflTradeStoryNet>(nets: readonly Net[], clubId: string): Net => {
  const net = nets.find((candidate) => candidate.clubId === clubId);
  if (!net) throw new Error(`No net for ${clubId}`);
  return net;
};
const pavOf = ({ value }: Pick<AflTradeStoryAsset, 'value'>) =>
  value.kind === 'known' ? Math.round(value.pav * 100) / 100 : value.pending;
/** What an asset became, as `player (club id) pav`. */
function became(asset: AflTradeStoryAsset): string {
  const { outcome } = asset;
  if (outcome.kind === 'player')
    return `${asset.label} → ${outcome.playerName} (${outcome.clubId}) ${pavOf(asset)}`;
  if (outcome.kind === 'bid_share')
    return `${asset.label} → share of ${outcome.playerName} (${outcome.clubId}) ${pavOf(asset)}`;
  if (outcome.kind === 'pending') return `${asset.label} → ${outcome.pending}`;
  return `${asset.label} → ${outcome.kind}`;
}
const everyAsset = (built: AflTradeStory) => built.lineage.trades.flatMap(({ assets }) => assets);

describe('realized trade story: the Cameron trade', () => {
  it('names the trade and its clubs', () => {
    expect(cameron.trade).toEqual({
      id: TRADE.cameron,
      year: 2020,
      clubs: [
        { clubId: CLUB.gee, clubName: 'Geelong' },
        { clubId: CLUB.gws, clubName: 'GWS' },
      ],
    });
    expect(cameron.events).toEqual([]);
    expect(cameron.checkpoint).toEqual({ kind: 'season_end', season: 2026 });
    expect(cameron.inputs).toEqual({
      structureId: cameronChainLines.structure.structureId,
      valueLinesId: cameronChainLines.valueLines.valueLinesId,
    });
  });

  it('shows both sides with what every asset became', () => {
    const [geelong, gws] = cameron.sides;
    // Highest value first: the structure lists legs by transfer id.
    expect(geelong!.received.map(became)).toEqual([
      'Jeremy Cameron → Jeremy Cameron (club:gee) 95.3',
      '2021 2nd round (GWS) → Paul Curtis (club:nth) 51.6',
      '2021 2nd round (ESS) → James Willis (club:gee) 0',
    ]);
    expect(gws!.received.map(became)).toEqual([
      '2021 4th round → Jase Burgoyne (club:pta) 43.2',
      'Pick 20 → pick 25 → Brayden Cook (club:ade) 23.5',
      'Pick 15 (WCE) → Ryan Angwin (club:gws) 20.7',
      'Pick 13 → Conor Stone (club:gws) 8.6',
    ]);
    expect(geelong!.gave).toEqual(gws!.received);
    expect(geelong!.receivedValue).toBeCloseTo(146.9, 9);
    expect(gws!.receivedValue).toBeCloseTo(96.0, 9);
    const curtis = geelong!.received[1]!.outcome;
    expect(curtis).toMatchObject({
      selection: { selectionNumber: 35, draftYear: 2021 },
      stint: 'open',
    });
  });

  it('is Geelong +50.9 and GWS −50.9 on the trade alone, from the value lines', () => {
    expect(netOf(cameron.nets.tradeAlone, CLUB.gee).net).toBeCloseTo(50.9, 9);
    expect(netOf(cameron.nets.tradeAlone, CLUB.gws).net).toBeCloseTo(-50.9, 9);
    expect(cameron.nets.tradeAlone.every(({ pendingCount }) => pendingCount === 0)).toBe(true);
    const lines = cameronChainLines.valueLines.content.trades.find(
      ({ transactionId }) => transactionId === TRADE.cameron
    )!;
    expect(cameron.nets.tradeAlone.map(({ clubId, net }) => [clubId, net])).toEqual(
      lines.clubs.map(({ clubId, points }) => [clubId, points.at(-1)!.net])
    );
  });

  it('shows the at-trade view beside the result, never subtracted', () => {
    const geelong = netOf(cameron.nets.tradeAlone, CLUB.gee);
    expect(geelong.atTrade.net).toBeCloseTo(28.1, 9);
    expect(geelong.atTrade.pending).toEqual([
      {
        assetId: 'pick:2021-r4-gee',
        assetKey: 'pick|pick:2021-r4-gee',
        direction: 'given',
        reason: 'slot_unknown',
      },
    ]);
    expect(netOf(cameron.nets.tradeAlone, CLUB.gws).atTrade.net).toBeCloseTo(-28.1, 9);
    // The result is the line at 2026 alone, not the change since the trade.
    expect(geelong.net).toBeCloseTo(50.9, 9);
    const cameronLeg = cameron.sides[0]!.received.find(
      ({ assetId }) => assetId === 'player:jeremy-cameron'
    );
    expect(cameronLeg!.atTrade).toEqual({ kind: 'known', pav: 70 });
    expect(cameronLeg!.value).toEqual({ kind: 'known', pav: 95.3 });
  });

  it('gives each club its net at every checkpoint: the at-trade view first, the result last', () => {
    for (const net of cameron.nets.tradeAlone) {
      expect(net.line[0]).toEqual({
        checkpoint: { kind: 'trade', season: 2020 },
        net: net.atTrade.net,
        pendingCount: net.atTrade.pendingCount,
      });
      expect(net.line.at(-1)).toMatchObject({ net: net.net, pendingCount: net.pendingCount });
      expect(net.line.at(-1)!.checkpoint).toEqual(cameron.checkpoint);
    }
    const [geelong, gws] = [CLUB.gee, CLUB.gws].map((clubId) =>
      netOf(cameron.nets.tradeAlone, clubId)
    );
    // Zero-sum at every checkpoint, not only the last.
    expect(geelong!.line.map(({ checkpoint }) => checkpoint)).toEqual(
      gws!.line.map(({ checkpoint }) => checkpoint)
    );
    geelong!.line.forEach((point, at) => expect(point.net + gws!.line[at]!.net).toBeCloseTo(0, 9));
    expect(geelong!.line.length).toBeGreaterThan(2);
  });

  it('follows each club’s next moves (secondary): Geelong −1.6 with pick 34’s share, GWS −57.6', () => {
    const geelong = netOf(cameron.nets.withNextMoves, CLUB.gee);
    expect(geelong.net).toBeCloseTo(50.9 - 51.6 - 9.342878 + 8.4, 5);
    expect(geelong).toMatchObject({ pendingCount: 0, tradeIds: [TRADE.cameron, TRADE.geeWbd] });
    const gws = netOf(cameron.nets.withNextMoves, CLUB.gws);
    expect(gws.net).toBeCloseTo(-57.6, 9);
    expect(gws).toMatchObject({ pendingCount: 0, tradeIds: [TRADE.cameron, TRADE.gwsCol] });
  });

  it('values every asset by what it became, the same in every trade it passes through', () => {
    const values = new Map<string, Set<string>>();
    for (const asset of [...everyAsset(cameron), ...everyAsset(story(TRADE.geeWbd))])
      values.set(
        asset.assetId,
        (values.get(asset.assetId) ?? new Set()).add(became(asset).split(' → ').at(-1)!)
      );
    expect(Object.fromEntries([...values].map(([id, seen]) => [id, [...seen]]))).toMatchObject({
      'player:jeremy-cameron': ['Jeremy Cameron (club:gee) 95.3'],
      'pick:2021-r2-gws': ['Paul Curtis (club:nth) 51.6'],
      'pick:2021-r2-ess': ['James Willis (club:gee) 0'],
      'pick:2020-13-gee': ['Conor Stone (club:gws) 8.6'],
      'pick:2020-15-wce': ['Ryan Angwin (club:gws) 20.7'],
      'pick:2020-20-gee': ['Brayden Cook (club:ade) 23.5'],
      'pick:2021-r4-gee': ['Jase Burgoyne (club:pta) 43.2'],
      'pick:2021-r1-col': ['Finn Callaghan (club:gws) 60'],
      'pick:2021-23-ade': ['Mitch Knevitt (club:gee) 8.4'],
      'pick:2020-30-gws': ['Liam McMahon (club:col) 0'],
      'pick:2020-27-ade': ["Nathan O'Driscoll (club:fre) 24.8"],
      'pick:2021-52-wbd': ['Flynn Kroeger (club:gee) 0'],
      'pick:2021-47-nth': ['Arthur Jones (club:wbd) 12.9'],
      'pick:2022-r3-nth': ['Harvey Gallagher (club:wbd) 11.3'],
    });
  });

  it('values a priced matched-bid pick as its share of the nominee, and an unpriced one pending', () => {
    const assets = [...everyAsset(cameron), ...everyAsset(story(TRADE.geeWbd))];
    const find = (assetId: string) => assets.find((candidate) => candidate.assetId === assetId)!;
    expect(became(find('pick:2021-34-gee'))).toBe(
      'Pick 34 · 2021 (GEE) → share of Sam Darcy (club:wbd) 9.34'
    );
    expect(find('pick:2021-34-gee').outcome).toMatchObject({ kind: 'bid_share', stint: 'open' });
    expect(became(find('pick:2021-42-nth'))).toBe('Pick 42 → share of Sam Darcy (club:wbd) 6.81');
    for (const assetId of ['pick:2022-r3-wbd', 'pick:2021-r3-ade'])
      expect(find(assetId)).toMatchObject({
        value: { kind: 'pending', pending: 'matched_bid' },
        outcome: { kind: 'pending', pending: 'matched_bid' },
      });
  });

  it('groups what each club ended up with, then the ones that got away', () => {
    const groups = cameron.players.map(
      (player) =>
        `${player.group} ${player.clubName}: ${player.outcome.kind === 'player' ? player.outcome.playerName : player.outcome.kind}`
    );
    expect(groups).toEqual([
      'ended_with Geelong: Jeremy Cameron',
      'ended_with Geelong: Mitch Knevitt',
      'ended_with Geelong: James Willis',
      'ended_with GWS: Finn Callaghan',
      'ended_with GWS: Ryan Angwin',
      'ended_with GWS: Conor Stone',
      'got_away North Melbourne: Paul Curtis',
      'got_away Port Adelaide: Jase Burgoyne',
      'got_away Adelaide: Brayden Cook',
      'got_away Western Bulldogs: bid_share',
      'got_away Collingwood: Liam McMahon',
    ]);
    const [cameronCard] = cameron.players;
    expect(cameronCard).toMatchObject({
      acquired: {
        tradeId: TRADE.cameron,
        fromClubId: CLUB.gws,
        fromClubName: 'GWS',
        label: 'Jeremy Cameron',
        pickLabel: null,
      },
      value: { kind: 'known', pav: 95.3 },
      stillAtClub: true,
    });
    const knevitt = cameron.players[1]!;
    expect(knevitt.acquired).toEqual({
      tradeId: TRADE.geeWbd,
      fromClubId: CLUB.wbd,
      fromClubName: 'Western Bulldogs',
      label: 'Pick 23 · 2021 (ADE)',
      pickLabel: 'Pick 23 · 2021 (ADE)',
    });
    const mcMahon = cameron.players.find(({ assetId }) => assetId === 'pick:2020-30-gws');
    expect(mcMahon).toMatchObject({ stillAtClub: false, outcome: { stint: 'closed' } });
  });

  it('links the six trades of the chain and its seven clubs, and no others', () => {
    const { trades } = cameron.lineage;
    expect(trades.map(({ tradeId }) => tradeId)).toEqual([
      TRADE.cameron,
      TRADE.gwsCol,
      TRADE.colAde,
      TRADE.colPta,
      TRADE.geeWbd,
      TRADE.wbdNth,
    ]);
    expect(new Set(trades.flatMap(({ clubs }) => clubs.map(({ clubId }) => clubId))).size).toBe(7);
    const colAde = trades.find(({ tradeId }) => tradeId === TRADE.colAde)!;
    expect(netOf(colAde.nets, CLUB.col).net).toBeCloseTo(1.3, 9);
    expect(netOf(colAde.nets, CLUB.ade)).toMatchObject({
      pending: [{ assetId: 'pick:2021-r3-ade', direction: 'given', reason: 'matched_bid' }],
    });
  });

  it('follows each asset hop by hop to its final selection', () => {
    const r2 = cameron.lineage.assets.find(({ assetId }) => assetId === 'pick:2021-r2-gws')!;
    expect(r2.hops.map(({ tradeId, clubId, relation }) => [tradeId, clubId, relation])).toEqual([
      [TRADE.cameron, CLUB.gee, 'this'],
      [TRADE.geeWbd, CLUB.wbd, 'after'],
      [TRADE.wbdNth, CLUB.nth, 'after'],
    ]);
    expect(r2.outcome).toMatchObject({
      kind: 'player',
      playerName: 'Paul Curtis',
      clubId: CLUB.nth,
    });
  });
});

describe('realized trade story: the 2021 Geelong ⇄ Bulldogs trade', () => {
  const swap = story(TRADE.geeWbd);

  it('is Geelong −52.5 and the Bulldogs +52.5 alone, then Bulldogs +32.0 with one bid pending', () => {
    expect(netOf(swap.nets.tradeAlone, CLUB.gee)).toMatchObject({ pendingCount: 0 });
    expect(netOf(swap.nets.tradeAlone, CLUB.gee).net).toBeCloseTo(-52.542878, 5);
    expect(netOf(swap.nets.tradeAlone, CLUB.wbd).net).toBeCloseTo(52.542878, 5);
    const bulldogs = netOf(swap.nets.withNextMoves, CLUB.wbd);
    expect(bulldogs.net).toBeCloseTo(52.542878 - 51.6 + 12.9 + 11.3 + 6.808924, 5);
    expect(bulldogs.pending).toEqual([
      {
        assetId: 'pick:2022-r3-wbd',
        assetKey: 'pick|pick:2022-r3-wbd',
        direction: 'given',
        reason: 'matched_bid',
      },
    ]);
    expect(bulldogs.tradeIds).toEqual([TRADE.geeWbd, TRADE.wbdNth]);
    expect(netOf(swap.nets.withNextMoves, CLUB.gee).net).toBeCloseTo(-52.542878, 5);
  });

  it('links two trades and three clubs, and shows where pick 32 came from', () => {
    expect(swap.lineage.trades.map(({ tradeId }) => tradeId)).toEqual([TRADE.geeWbd, TRADE.wbdNth]);
    const wbdNth = swap.lineage.trades[1]!;
    expect(netOf(wbdNth.nets, CLUB.wbd).net).toBeCloseTo(-27.4 + 6.808924, 5);
    const pick32 = swap.lineage.assets.find(({ assetId }) => assetId === 'pick:2021-r2-gws')!;
    expect(pick32.hops[0]).toMatchObject({
      tradeId: TRADE.cameron,
      fromClubId: CLUB.gws,
      clubId: CLUB.gee,
      relation: 'before',
    });
  });
});

describe('realized trade story invariants', () => {
  it('makes every trade zero-sum on its known values, with each pending asset on both sides', () => {
    for (const { transactionId } of cameronChainLines.structure.content.trades) {
      const { tradeAlone } = story(transactionId).nets;
      expect(tradeAlone.reduce((total, { net }) => total + net, 0)).toBeCloseTo(0, 9);
      const pending = tradeAlone.flatMap(({ pending: assets }) => assets);
      const received = pending.filter(({ direction }) => direction === 'received');
      expect(received.map(({ assetId }) => assetId).sort()).toEqual(
        pending
          .filter(({ direction }) => direction === 'given')
          .map(({ assetId }) => assetId)
          .sort()
      );
    }
  });

  it('adds each side up to its net: known received minus given, and the same pending assets', () => {
    const known = (assets: readonly AflTradeStoryAsset[]) =>
      assets.reduce((sum, { value }) => sum + (value.kind === 'known' ? value.pav : 0), 0);
    const pendingOf = (assets: readonly AflTradeStoryAsset[], direction: string) =>
      assets
        .filter(({ value }) => value.kind === 'pending')
        .map(({ assetKey }) => `${direction}|${assetKey}`);
    for (const { transactionId } of cameronChainLines.structure.content.trades) {
      const { sides, nets } = story(transactionId);
      for (const side of sides) {
        const net = netOf(nets.tradeAlone, side.clubId);
        expect(known(side.received) - known(side.gave)).toBeCloseTo(net.net, 6);
        expect(side.receivedValue).toBeCloseTo(known(side.received), 9);
        expect(
          [...pendingOf(side.received, 'received'), ...pendingOf(side.gave, 'given')].sort()
        ).toEqual(net.pending.map(({ assetKey, direction }) => `${direction}|${assetKey}`).sort());
      }
    }
  });

  it('fails closed on a missing name instead of guessing', () => {
    const names = { ...cameronChainNames, clubs: new Map([[CLUB.gee, 'Geelong']]) };
    expect(() => buildAflTradeStory(cameronChainLines, TRADE.cameron, names)).toThrow(
      'The trade story has no name for club club:gws.'
    );
    expect(() => story('trade:unknown')).toThrow(
      'The trade story has no trade trade:unknown in its structure.'
    );
  });

  it('refuses value lines that are not sealed over their content or not on this structure', () => {
    const { structure, valueLines } = cameronChainLines;
    const tampered = {
      ...valueLines,
      content: { ...valueLines.content, assets: valueLines.content.assets.slice(1) },
    };
    expect(() =>
      buildAflTradeStory({ structure, valueLines: tampered }, TRADE.cameron, cameronChainNames)
    ).toThrow('The value lines do not match their content address.');
    // A validly sealed structure of another candidate: only the structure check can refuse it.
    const otherStructure = createAflTradeStructure({
      ...structure.content,
      inputs: { candidateId: `external-reconciliation:${'0'.repeat(64)}` },
    });
    expect(() =>
      buildAflTradeStory(
        { structure: otherStructure, valueLines },
        TRADE.cameron,
        cameronChainNames
      )
    ).toThrow('The value lines were not computed on this trade structure.');
  });
});
