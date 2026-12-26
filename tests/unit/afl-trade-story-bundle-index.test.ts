import { beforeEach, describe, expect, it, vi } from 'vitest';

import { sampleTradeStoryBundle } from '../fixtures/aflTradeStorySampleBundle';
import { createAflTradeStoryBundleSource } from '@/server/aflTradeIntelligence/development/tradeStoryBundle';

const counted = vi.hoisted(() => ({ built: 0 }));

vi.mock(
  '@/server/aflTradeIntelligence/valuation/realizedTradeStoryAssets',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('@/server/aflTradeIntelligence/valuation/realizedTradeStoryAssets')
      >();
    return {
      ...actual,
      AflTradeStoryIndex: class extends actual.AflTradeStoryIndex {
        constructor(...input: ConstructorParameters<typeof actual.AflTradeStoryIndex>) {
          counted.built += 1;
          super(...input);
        }
      },
    };
  }
);

describe('the trade story bundle’s index', () => {
  beforeEach(() => {
    counted.built = 0;
  });

  it('is built once for every trade and club, and not for the list', () => {
    const source = createAflTradeStoryBundleSource(sampleTradeStoryBundle());
    const { stories } = source.list();
    expect(stories.length).toBeGreaterThan(1);
    expect(counted.built).toBe(0);

    for (const { tradeId } of stories) expect(source.load(tradeId)?.story.trade.id).toBe(tradeId);
    const clubIds = [...new Set(stories.flatMap((story) => story.clubIds))];
    expect(clubIds.length).toBeGreaterThan(1);
    for (const clubId of clubIds) expect(source.loadClub(clubId)?.chains.clubId).toBe(clubId);
    expect(counted.built).toBe(1);
  });

  it('lists the trades when the value lines’ seal is broken, and fails every page', () => {
    const { bundleId, content } = sampleTradeStoryBundle();
    const source = createAflTradeStoryBundleSource({
      bundleId,
      content: {
        ...content,
        valueLines: { ...content.valueLines, valueLinesId: `value-lines:${'0'.repeat(64)}` },
      },
    });
    const [first, second] = source.list().stories;
    const refused = /do not match their content address/;
    expect(() => source.load(first!.tradeId)).toThrow(refused);
    expect(() => source.load(second!.tradeId)).toThrow(refused);
    expect(() => source.loadClub(first!.clubIds[0]!)).toThrow(refused);
  });
});
