import 'server-only';

import { logger } from '@/lib/logger';

import {
  createAflTradeStoryBundleSource,
  verifyAflTradeStoryBundleAddress,
} from '../development/tradeStoryBundle';
import type {
  AflTradeClubChainsModel,
  AflTradeStorySampleList,
  AflTradeStorySampleSource,
} from '../development/tradeStorySamples';
import type { AflTradePageModel } from '../valuation/realizedTradePageContracts';
import { correctPlayerNames } from './playerNameCorrections';
import { loadStoredTradeStoryBundle } from './publicTradeBundleStore';

/**
 * The public trade pages' only way in (/afl/trades, statlyaus/Statly#789). A trade story bundle is
 * built private: it says `publicationProhibited` about itself, and its id is a hash of its content.
 * Publication is therefore an owner decision about one exact bundle, held in configuration as that
 * bundle's id. The reader shows the stored bundle only when the pages are switched on, the bundle
 * verifies, and its id is the approved one. Anything else is unavailable: never the samples, never a
 * different bundle, never a partial page.
 */

export interface PublicTradeStoryReadEnvironment {
  AFL_TRADE_STORY_PUBLIC_ENABLED?: string;
  /** The owner-approved `trade-story-bundle:<sha256>` id. */
  AFL_TRADE_STORY_PUBLIC_BUNDLE_ID?: string;
}

export interface PublicTradeStoryReadDependencies {
  environment(): PublicTradeStoryReadEnvironment;
  /** The stored bundle's JSON text for the approved id, or null when there is none. */
  loadBundleText(approvedId: string): Promise<string | null>;
}

/** `available: false` is the whole surface being off; `value: null` is one trade or club not found. */
/**
 * Why the trades are not being served. `off`: switched off, or no well-formed approved id; only a
 * configuration change, which needs a deploy, changes that, so a page may be kept until the next
 * deploy. `failed`: switched on but the approved bundle could not be loaded; that can clear without
 * a deploy, so a page showing it must not be kept.
 */
export type PublicTradeStoryUnavailableReason = 'off' | 'failed';

export type PublicTradeStoryRead<T> =
  | { readonly available: false; readonly reason: PublicTradeStoryUnavailableReason }
  | { readonly available: true; readonly value: T };

export interface PublicTradeStoryReads {
  listStories(): Promise<PublicTradeStoryRead<AflTradeStorySampleList>>;
  loadStory(tradeId: string): Promise<PublicTradeStoryRead<AflTradePageModel | null>>;
  loadClubChains(clubId: string): Promise<PublicTradeStoryRead<AflTradeClubChainsModel | null>>;
}

const OFF = { available: false, reason: 'off' } as const;
const FAILED = { available: false, reason: 'failed' } as const;
const BUNDLE_ID = /^trade-story-bundle:[a-f0-9]{64}$/u;

export function createPublicTradeStoryReads(
  dependencies: PublicTradeStoryReadDependencies
): PublicTradeStoryReads {
  // One verified source per approved id, shared by reads that arrive while it loads (a page and its
  // metadata on a cold start), so the bundle downloads once. A failed load is not kept, so the next
  // request tries again.
  let loaded: { approvedId: string; source: Promise<AflTradeStorySampleSource | null> } | null =
    null;

  async function load(approvedId: string): Promise<AflTradeStorySampleSource | null> {
    try {
      const text = await dependencies.loadBundleText(approvedId);
      if (text === null) {
        logger.warn('Public trade pages are on but the approved bundle is not stored', {
          approvedId,
        });
        return null;
      }
      const bundle = verifyAflTradeStoryBundleAddress(JSON.parse(text));
      if (bundle.bundleId !== approvedId) {
        logger.warn(
          'Public trade pages are on but the stored bundle does not match the approved id',
          {
            approvedId,
            storedId: bundle.bundleId,
          }
        );
        return null;
      }
      // Corrected after the id check, which covers the stored content as it was approved.
      const { names } = bundle.content;
      const corrected = {
        ...bundle,
        content: {
          ...bundle.content,
          names: { ...names, players: correctPlayerNames(names.players) },
        },
      };
      return createAflTradeStoryBundleSource(corrected, { audience: 'public' });
    } catch (error) {
      logger.error('Public trade pages are on but the approved bundle could not be loaded', error, {
        approvedId,
      });
      return null;
    }
  }

  async function source(): Promise<AflTradeStorySampleSource | 'off' | 'failed'> {
    const environment = dependencies.environment();
    if (environment.AFL_TRADE_STORY_PUBLIC_ENABLED?.trim().toLowerCase() !== 'true') return 'off';
    const approvedId = environment.AFL_TRADE_STORY_PUBLIC_BUNDLE_ID?.trim() ?? '';
    if (!BUNDLE_ID.test(approvedId)) {
      logger.warn('Public trade pages are on but the approved bundle id is malformed', {
        approvedId,
      });
      return 'off';
    }
    if (loaded?.approvedId === approvedId) return (await loaded.source) ?? 'failed';
    const pending = load(approvedId);
    loaded = { approvedId, source: pending };
    const result = await pending;
    if (result === null && loaded?.source === pending) loaded = null;
    return result ?? 'failed';
  }

  async function read<T>(
    select: (from: AflTradeStorySampleSource) => T
  ): Promise<PublicTradeStoryRead<T>> {
    const from = await source();
    if (from === 'off') return OFF;
    if (from === 'failed') return FAILED;
    return { available: true, value: select(from) };
  }

  return {
    listStories: () => read((from) => from.list()),
    loadStory: (tradeId) => read((from) => from.load(tradeId)),
    loadClubChains: (clubId) => read((from) => from.loadClub(clubId)),
  };
}

export const publicTradeStoryReads = createPublicTradeStoryReads({
  environment: () => ({
    AFL_TRADE_STORY_PUBLIC_ENABLED: process.env.AFL_TRADE_STORY_PUBLIC_ENABLED,
    AFL_TRADE_STORY_PUBLIC_BUNDLE_ID: process.env.AFL_TRADE_STORY_PUBLIC_BUNDLE_ID,
  }),
  loadBundleText: (approvedId) =>
    loadStoredTradeStoryBundle(approvedId, {
      AFL_TRADE_STORY_PUBLIC_BUNDLE_PATH: process.env.AFL_TRADE_STORY_PUBLIC_BUNDLE_PATH,
      AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET: process.env.AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET,
    }),
});
