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

  it('refuses a bid whose leftover pick shares a value with a player traded on', () => {
    const match = {
      bidMatchId: 'bid-1',
      draftYear: 2021,
      clubId: 'b',
      nominee: { playerId: 'y', firstStint: { clubId: 'b' } },
      pricing: {
        status: 'shared',
        leftover: {
          use: {
            status: 'selected',
            selectionNumber: 13,
            playerId: 'e',
            firstStint: { clubId: 'b' },
          },
        },
      },
      spentPicks: [],
    };
    expect(() =>
      closeAflTradeStoryBundleTradedOnStints(bundle([{ match } as unknown as AflTradePageBidMatch]))
    ).toThrow('Bid bid-1 has a leftover pick and y was traded on');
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
