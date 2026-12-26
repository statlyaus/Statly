import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createPublicTradeStoryReads,
  type PublicTradeStoryReadEnvironment,
} from '@/server/aflTradeIntelligence/publication/publicTradeStoryReads';
import { loadStoredTradeStoryBundle } from '@/server/aflTradeIntelligence/publication/publicTradeBundleStore';

import { sampleTradeStoryBundle } from '../fixtures/aflTradeStorySampleBundle';

vi.mock('server-only', () => ({}));
const logger = vi.hoisted(() => ({ error: vi.fn(), warn: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger }));

/**
 * The public trade pages (/afl/trades) show one owner-approved trade story bundle and nothing else.
 * A bundle says "publication prohibited" about itself and its id is a hash of its content, so the
 * approval is the exact id held in configuration. Anything short of that reads as unavailable.
 */

const bundle = sampleTradeStoryBundle();
const text = JSON.stringify(bundle);
const OFF = { available: false, reason: 'off' } as const;
const FAILED = { available: false, reason: 'failed' } as const;
const approved: PublicTradeStoryReadEnvironment = {
  AFL_TRADE_STORY_PUBLIC_ENABLED: 'true',
  AFL_TRADE_STORY_PUBLIC_BUNDLE_ID: bundle.bundleId,
};

function reads(
  environment: PublicTradeStoryReadEnvironment,
  loadBundleText: (approvedId: string) => Promise<string | null> = async () => text
) {
  const load = vi.fn(loadBundleText);
  return {
    load,
    reads: createPublicTradeStoryReads({ environment: () => environment, loadBundleText: load }),
  };
}

describe('public trade story reads', () => {
  it('serves the approved bundle: the list, a trade and a club', async () => {
    const { reads: r } = reads(approved);
    const list = await r.listStories();
    expect(list.available).toBe(true);
    if (!list.available) return;
    expect(list.value.stories.length).toBeGreaterThan(0);
    const first = list.value.stories[0]!;
    const story = await r.loadStory(first.tradeId);
    expect(story).toMatchObject({ available: true });
    expect(story.available && story.value?.story.trade.id).toBe(first.tradeId);
    const club = await r.loadClubChains(first.clubIds[0]!);
    expect(club.available && club.value !== null).toBe(true);
  });

  it('labels the source for the public, not as private', async () => {
    const list = await reads(approved).reads.listStories();
    expect(list.available && list.value.source.label).not.toMatch(/private|not for publication/iu);
  });

  it('answers not found, not unavailable, for a trade or club the bundle does not hold', async () => {
    const { reads: r } = reads(approved);
    expect(await r.loadStory('external-transaction:missing')).toEqual({
      available: true,
      value: null,
    });
    expect(await r.loadClubChains('club:missing')).toEqual({ available: true, value: null });
  });

  it('is off and never loads the bundle while switched off', async () => {
    for (const flag of [undefined, 'false', '1', '']) {
      const { reads: r, load } = reads({ ...approved, AFL_TRADE_STORY_PUBLIC_ENABLED: flag });
      expect(await r.listStories()).toEqual(OFF);
      expect(await r.loadStory('x')).toEqual(OFF);
      expect(await r.loadClubChains('x')).toEqual(OFF);
      expect(load).not.toHaveBeenCalled();
    }
  });

  // Only a configuration change, which needs a deploy, can turn these on, so a page may keep them.
  it('is off with no approved bundle id, or a malformed one', async () => {
    const { reads: r, load } = reads({ AFL_TRADE_STORY_PUBLIC_ENABLED: 'true' });
    expect(await r.listStories()).toEqual(OFF);
    const malformed = reads({ ...approved, AFL_TRADE_STORY_PUBLIC_BUNDLE_ID: 'not-a-bundle-id' });
    expect(await malformed.reads.loadStory('x')).toEqual(OFF);
    expect(load).not.toHaveBeenCalled();
    expect(malformed.load).not.toHaveBeenCalled();
  });

  // A load can fail for a while (storage down, a bundle not yet stored) and then work without a
  // deploy, so a page must not keep this answer.
  it('failed when the stored bundle is not the approved one', async () => {
    const { reads: r } = reads({
      ...approved,
      AFL_TRADE_STORY_PUBLIC_BUNDLE_ID: `trade-story-bundle:${'0'.repeat(64)}`,
    });
    expect(await r.listStories()).toEqual(FAILED);
  });

  it('failed when the bundle is missing, unreadable or altered', async () => {
    expect(await reads(approved, async () => null).reads.listStories()).toEqual(FAILED);
    expect(await reads(approved, async () => '{not json').reads.listStories()).toEqual(FAILED);
    expect(
      await reads(approved, async () => {
        throw new Error('storage down');
      }).reads.listStories()
    ).toEqual(FAILED);
    const altered = JSON.parse(text) as { content: { names: { clubs: [string, string][] } } };
    altered.content.names.clubs[0]![1] = 'Altered';
    expect(await reads(approved, async () => JSON.stringify(altered)).reads.listStories()).toEqual(
      FAILED
    );
  });

  it('is off when nothing says where the bundle is, and on a trades-only preview that cannot load it', async () => {
    const nowhere = reads(approved, (id) => loadStoredTradeStoryBundle(id, {}));
    vi.stubEnv('AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET', '');
    expect(await nowhere.reads.listStories()).toEqual(OFF);
    expect(await nowhere.reads.status()).toBe('off');
    vi.unstubAllEnvs();
    const noKey = async () => Promise.reject(new Error('Could not load the default credentials'));
    expect(await reads(approved, noKey).reads.status()).toBe('failed');
    const preview = reads({ ...approved, STATLY_TRADES_ONLY: 'true' }, noKey);
    expect(await preview.reads.listStories()).toEqual(OFF);
  });

  it('says whether the bundle loaded, from the same load as the pages', async () => {
    const { reads: reader, load } = reads(approved);
    expect(await reader.status()).toBe('ready');
    expect((await reader.listStories()).available).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('loads and verifies the bundle once, and retries after a failed load', async () => {
    const { reads: r, load } = reads(approved);
    await r.listStories();
    await r.loadStory('x');
    await r.loadClubChains('x');
    expect(load).toHaveBeenCalledTimes(1);
    expect(load).toHaveBeenCalledWith(bundle.bundleId);

    let calls = 0;
    const flaky = reads(approved, async () => (++calls === 1 ? null : text));
    expect(await flaky.reads.listStories()).toEqual(FAILED);
    expect((await flaky.reads.listStories()).available).toBe(true);
  });

  it('shares one load between reads that arrive together, as a page and its metadata do', async () => {
    const { reads: r, load } = reads(approved);
    const [list, story] = await Promise.all([r.listStories(), r.loadStory('x')]);
    expect(list.available && story.available).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);

    // A shared load that fails is not kept: the next read tries again.
    let calls = 0;
    const flaky = reads(approved, async () => (++calls === 1 ? null : text));
    const both = await Promise.all([flaky.reads.listStories(), flaky.reads.listStories()]);
    expect(both).toEqual([FAILED, FAILED]);
    expect((await flaky.reads.listStories()).available).toBe(true);
    expect(flaky.load).toHaveBeenCalledTimes(2);
  });

  describe('says why the switched-on pages are unavailable', () => {
    beforeEach(() => {
      logger.error.mockClear();
      logger.warn.mockClear();
    });

    it('warns about a malformed approved id', async () => {
      await reads({ ...approved, AFL_TRADE_STORY_PUBLIC_BUNDLE_ID: 'nope' }).reads.listStories();
      expect(logger.warn).toHaveBeenCalledWith(expect.stringMatching(/malformed/u), {
        approvedId: 'nope',
      });
    });

    it('warns when the approved bundle is not stored', async () => {
      await reads(approved, async () => null).reads.listStories();
      expect(logger.warn).toHaveBeenCalledWith(expect.stringMatching(/not stored/u), {
        approvedId: bundle.bundleId,
      });
    });

    it('warns when the stored bundle is a different one', async () => {
      const otherId = `trade-story-bundle:${'0'.repeat(64)}`;
      await reads(
        { ...approved, AFL_TRADE_STORY_PUBLIC_BUNDLE_ID: otherId },
        async () => text
      ).reads.listStories();
      expect(logger.warn).toHaveBeenCalledWith(expect.stringMatching(/does not match/u), {
        approvedId: otherId,
        storedId: bundle.bundleId,
      });
    });

    it('logs a load or verification failure as an error', async () => {
      const failure = new Error('storage down');
      await reads(approved, async () => {
        throw failure;
      }).reads.listStories();
      expect(logger.error).toHaveBeenCalledWith(
        expect.stringMatching(/could not be loaded/u),
        failure,
        {
          approvedId: bundle.bundleId,
        }
      );
    });

    it('logs nothing while switched off', async () => {
      await reads({}).reads.listStories();
      expect(logger.warn).not.toHaveBeenCalled();
      expect(logger.error).not.toHaveBeenCalled();
    });
  });
});
