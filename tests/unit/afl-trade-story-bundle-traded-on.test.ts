import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  sealAflTradeStoryBundle,
  verifyAflTradeStoryBundle,
} from '@/server/aflTradeIntelligence/development/tradeStoryBundle';
import { closeAflTradeStoryBundleTradedOnStints } from '@/server/aflTradeIntelligence/development/tradeStoryBundleTradedOn';
import {
  samplePoints as at,
  sealAflTradeStorySample,
} from '@/server/aflTradeIntelligence/development/tradeStorySampleLines';
import { AFL_TRADE_REVIEWED_DELISTINGS } from '@/server/aflTradeIntelligence/valuation/reviewedDelistings';
import type { AflTradePageBidMatch } from '@/server/aflTradeIntelligence/valuation/realizedTradePageContracts';
import type {
  AflTradeValueLineAsset,
  AflTradeValueLinePoint,
} from '@/server/aflTradeIntelligence/valuation/valueLineContracts';
import { runCloseTradedOnCommand } from '../../Scripts/close-trade-story-bundle-traded-on';

vi.mock('server-only', () => ({}));

const NOW = at.seasonEnd(2026);
/** An open stint: 12 PAV produced, and 9 more expected. */
const open = (tenure: number): AflTradeValueLinePoint => ({
  ...at.stint(NOW, 21),
  produced: 12,
  expectedRemaining: 9,
  tenure,
});
const line = (
  asset: Pick<AflTradeValueLineAsset, 'assetKey' | 'kind' | 'basis' | 'playerId' | 'clubId'> &
    Partial<AflTradeValueLineAsset>
): AflTradeValueLineAsset => ({
  pickId: null,
  draftYear: null,
  share: null,
  points: [open(5)],
  ...asset,
});
const leg = (transferId: string, assetKey: string, from: string, to: string, year: number) => ({
  transferId,
  assetKind: assetKey.startsWith('player|') ? ('player' as const) : ('pick' as const),
  assetKey,
  sendingClubId: from,
  receivingClubId: to,
  atTrade: at.stint(at.trade(year), 15),
});

/** B got X and the pick that became Y in 2021, and Z it still has; it traded X and Y on in 2026. */
function bundle(bidMatches: AflTradePageBidMatch[] = []) {
  const traded = (playerId: string, clubId: string, from: number, points = [open(5)]) =>
    line({
      assetKey: `player|${playerId}|${clubId}|${from}`,
      kind: 'player',
      basis: 'traded_player',
      playerId,
      clubId,
      points,
    });
  const { structure, valueLines } = sealAflTradeStorySample({
    throughSeason: 2026,
    assets: [
      traded('x', 'b', 2022),
      traded('z', 'b', 2022),
      line({
        assetKey: 'pick|p',
        kind: 'pick',
        basis: 'pick_selected',
        pickId: 'p',
        playerId: 'y',
        clubId: 'b',
        draftYear: 2021,
      }),
      traded('x', 'c', 2027, []),
      traded('y', 'c', 2027, []),
    ],
    trades: [
      {
        transactionId: 't1',
        tradeYear: 2021,
        legs: [
          leg('1x', 'player|x|b|2022', 'a', 'b', 2021),
          leg('1z', 'player|z|b|2022', 'a', 'b', 2021),
          leg('1p', 'pick|p', 'a', 'b', 2021),
        ],
      },
      {
        transactionId: 't2',
        tradeYear: 2026,
        legs: [
          leg('2x', 'player|x|c|2027', 'b', 'c', 2026),
          leg('2y', 'player|y|c|2027', 'b', 'c', 2026),
        ],
      },
    ],
  });
  return sealAflTradeStoryBundle({
    schemaVersion: 'afl-trade-story-bundle/v1',
    environment: 'non_production',
    structure,
    valueLines,
    names: { clubs: [], players: [['x', 'Player X']], labels: [] },
    bidMatches,
    publicationEligible: false,
    publicationProhibited: true,
  });
}

describe('closeAflTradeStoryBundleTradedOnStints', () => {
  it('leaves a player traded on worth what he produced, in his line, his trade and its nets', () => {
    const before = bundle();
    const after = closeAflTradeStoryBundleTradedOnStints(before);
    expect(verifyAflTradeStoryBundle(after).bundleId).not.toBe(before.bundleId);
    const { assets, trades } = after.content.valueLines.content;
    const last = (key: string) => assets.find(({ assetKey }) => assetKey === key)!.points.at(-1)!;
    for (const key of ['player|x|b|2022', 'pick|p'])
      expect(last(key)).toMatchObject({ state: 'closed', value: 12, expectedRemaining: 0 });
    expect(last('player|z|b|2022')).toEqual(open(5));
    const t1 = trades.find(({ transactionId }) => transactionId === 't1')!;
    const net = (clubId: string) =>
      t1.clubs.find((club) => club.clubId === clubId)!.points.at(-1)!.net;
    expect(net('b')).toBe(12 + 12 + 21);
    expect(net('a')).toBe(-net('b'));
    // What each trade looked like on the day does not move, nor does anything outside the lines.
    expect(t1.legs.map(({ atTrade }) => atTrade.value)).toEqual([15, 15, 15]);
    expect({ ...after.content, valueLines: null }).toEqual({ ...before.content, valueLines: null });
  });

  it('changes nothing the second time', () => {
    const once = closeAflTradeStoryBundleTradedOnStints(bundle());
    expect(closeAflTradeStoryBundleTradedOnStints(once).bundleId).toBe(once.bundleId);
  });

  it('lists each reviewed player once per club, with a source', () => {
    const keys = AFL_TRADE_REVIEWED_DELISTINGS.map(
      ({ playerId, fromClubId }) => `${playerId}|${fromClubId}`
    );
    expect(keys).toHaveLength(79);
    expect(new Set(keys).size).toBe(keys.length);
    for (const { playerId, fromClubId, source } of AFL_TRADE_REVIEWED_DELISTINGS) {
      expect(playerId).toMatch(/^player:[0-9a-f]{64}$/u);
      expect(fromClubId).toMatch(/^club:[0-9a-f]{64}$/u);
      expect(source).toMatch(/^https:\/\/www\.afl\.com\.au\/news\//u);
    }
  });

  it.each(AFL_TRADE_REVIEWED_DELISTINGS)(
    'closes $player’s stint at the end of the season he left after, and not before',
    ({ playerId, fromClubId, tradeYear }) => {
      const assetKey = `player|${playerId}|${fromClubId}|${tradeYear}`;
      const point = (season: number) => ({ ...open(1), checkpoint: at.seasonEnd(season) });
      const { structure, valueLines } = sealAflTradeStorySample({
        throughSeason: tradeYear + 1,
        assets: [
          line({
            assetKey,
            kind: 'player',
            basis: 'traded_player',
            playerId,
            clubId: fromClubId,
            points: [point(tradeYear - 1), point(tradeYear), point(tradeYear + 1)],
          }),
        ],
        trades: [
          {
            transactionId: 't1',
            tradeYear: tradeYear - 1,
            legs: [leg('1h', assetKey, 'a', fromClubId, tradeYear - 1)],
          },
        ],
      });
      const after = closeAflTradeStoryBundleTradedOnStints(
        sealAflTradeStoryBundle({ ...bundle().content, structure, valueLines })
      );
      const { points } = after.content.valueLines.content.assets[0]!;
      expect(points.map(({ state, value }) => [state, value])).toEqual([
        ['open', 21],
        ['closed', 12],
        ['closed', 12],
      ]);
    }
  );

  describe('a last spent pick that also carries a leftover pick', () => {
    /** Q is 60% of nominee N alone; P is 40% of N plus E, whom the leftover pick became. */
    const spent = (traded: 'n' | 'e' | 'both', nomineeAlone = true) => {
      const produced = { n: 10, e: 4 };
      const remaining = { n: 20, e: 6 };
      const share = (assetKey: string, part: number, extra: number) =>
        line({
          assetKey,
          kind: 'pick',
          basis: 'pick_matched_bid_share',
          pickId: assetKey.slice(5),
          playerId: 'n',
          clubId: 'b',
          draftYear: 2021,
          share: part,
          points: [
            {
              ...open(5),
              value: part * (produced.n + remaining.n) + extra * (produced.e + remaining.e),
              produced: part * produced.n + extra * produced.e,
              expectedRemaining: part * remaining.n + extra * remaining.e,
            },
          ],
        });
      const gone = traded === 'both' ? ['n', 'e'] : [traded];
      const { structure, valueLines } = sealAflTradeStorySample({
        throughSeason: 2026,
        assets: [
          share('pick|q', 0.6, 0),
          share('pick|p', 0.4, 1),
          ...gone.map((playerId) =>
            line({
              assetKey: `player|${playerId}|c|2027`,
              kind: 'player',
              basis: 'traded_player',
              playerId,
              clubId: 'c',
              points: [],
            })
          ),
        ],
        trades: [
          {
            transactionId: 't1',
            tradeYear: 2021,
            legs: [leg('1q', 'pick|q', 'a', 'b', 2021), leg('1p', 'pick|p', 'a', 'b', 2021)],
          },
          {
            transactionId: 't2',
            tradeYear: 2026,
            legs: gone.map((id) => leg(`2${id}`, `player|${id}|c|2027`, 'b', 'c', 2026)),
          },
        ],
      });
      const match = {
        bidMatchId: 'bid-1',
        draftYear: 2021,
        clubId: 'b',
        nominee: { playerId: 'n', firstStint: { clubId: 'b' } },
        pricing: {
          status: 'shared',
          leftover: {
            spentNativePickId: 'native-p',
            use: {
              status: 'selected',
              selectionNumber: 13,
              playerId: 'e',
              firstStint: { clubId: 'b' },
            },
          },
        },
        spentPicks: [
          ...(nomineeAlone
            ? [{ nativePickId: 'native-q', pickId: 'q', use: 'full', share: 0.6 }]
            : []),
          { nativePickId: 'native-p', pickId: 'p', use: 'partial', share: 0.4 },
        ],
      };
      const result = closeAflTradeStoryBundleTradedOnStints(
        sealAflTradeStoryBundle({
          ...bundle().content,
          structure,
          valueLines,
          bidMatches: [{ match } as unknown as AflTradePageBidMatch],
        })
      );
      const [t1] = result.content.valueLines.content.trades;
      const net = t1!.clubs.find(({ clubId }) => clubId === 'b')!.points.at(-1)!.net;
      const point = (key: string) =>
        result.content.valueLines.content.assets
          .find(({ assetKey }) => assetKey === key)!
          .points.at(-1)!;
      return { p: point('pick|p'), q: point('pick|q'), net };
    };

    it('keeps what the leftover player is expected to add when the nominee is traded on', () => {
      const { p, q, net } = spent('n');
      expect(q).toMatchObject({ state: 'closed', value: 6 });
      expect(p).toMatchObject({ state: 'open', produced: 8, expectedRemaining: 6, value: 14 });
      expect(net).toBe(20);
    });

    it('keeps the nominee’s share when the leftover player is traded on', () => {
      const { p, q } = spent('e');
      expect(q).toMatchObject({ state: 'open', value: 18 });
      expect(p).toMatchObject({ state: 'open', produced: 8, expectedRemaining: 8, value: 16 });
    });

    it('closes the pick when both are traded on', () => {
      expect(spent('both').p).toMatchObject({ state: 'closed', value: 8, expectedRemaining: 0 });
    });

    it('refuses when no other spent pick gives the nominee alone', () => {
      expect(() => spent('n', false)).toThrow('Bid bid-1: no other spent pick');
    });
  });
});

describe('close-trade-story-bundle-traded-on', () => {
  const folders: string[] = [];
  afterEach(async () => {
    for (const folder of folders.splice(0)) await rm(folder, { recursive: true });
  });

  it('writes the corrected bundle to a new file and names who moved', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'traded-on-'));
    folders.push(folder);
    const [from, out] = [join(folder, 'in.json'), join(folder, 'out.json')];
    await writeFile(from, JSON.stringify(bundle()));
    const printed: string[] = [];
    const argv = ['--in', from, '--out', out];
    const after = await runCloseTradedOnCommand({ argv, writeOutput: (row) => printed.push(row) });
    expect(JSON.parse(await readFile(out, 'utf8')).bundleId).toBe(after.bundleId);
    expect(JSON.parse(printed[0]!).moved).toContainEqual({
      player: 'Player X',
      basis: 'traded_player',
      from: 21,
      to: 12,
    });
    await expect(runCloseTradedOnCommand({ argv })).rejects.toThrow('never overwritten');
    await expect(
      runCloseTradedOnCommand({ argv: ['--in', out, '--out', join(folder, 'again.json')] })
    ).rejects.toThrow('already closes');
  });
});
