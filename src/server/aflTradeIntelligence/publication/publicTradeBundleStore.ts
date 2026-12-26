import 'server-only';

import { access, readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { gunzipSync } from 'node:zlib';

import type { Storage } from '@google-cloud/storage';

import { verifyAflTradeStoryBundle } from '../development/tradeStoryBundle';

/**
 * Where the public trade pages' bundle lives (statlyaus/Statly#789). The repository is public and
 * never holds generated output, so in production the bundle sits in a private Google Cloud Storage
 * bucket (`AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET`), one immutable object per bundle id under
 * `afl-trade-story-bundles/<sha256>.json`. Only the bundle whose id the owner approved
 * (`AFL_TRADE_STORY_PUBLIC_BUNDLE_ID`) can be stored, so an upload cannot put other numbers in
 * front of readers. A local run reads the file at `AFL_TRADE_STORY_PUBLIC_BUNDLE_PATH` instead.
 */

/** Neither a bucket nor a local file is configured, so only a configuration change can serve a bundle. */
export class TradeBundleStoreNotConfiguredError extends Error {
  constructor() {
    super('AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET is not configured');
    this.name = 'TradeBundleStoreNotConfiguredError';
  }
}

const STORE_NAME = 'afl-trade-story-bundles';
const BUNDLE_ID = /^trade-story-bundle:([a-f0-9]{64})$/u;
const MAXIMUM_BUNDLE_BYTES = 96 * 1024 * 1024;

/** The blob operations the store needs; Google Cloud Storage in production, a map in tests. */
export interface TradeStoryBundleBlobs {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  has?(key: string): Promise<boolean>;
}

export interface TradeStoryBundleStoreEnvironment {
  AFL_TRADE_STORY_PUBLIC_BUNDLE_ID?: string;
  AFL_TRADE_STORY_PUBLIC_BUNDLE_PATH?: string;
  AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET?: string;
}

export type StoreTradeStoryBundleResult =
  | { readonly stored: true; readonly bundleId: string; readonly bytes: number }
  | {
      readonly stored: false;
      readonly reason: 'no_approved_bundle_id' | 'not_a_valid_bundle' | 'not_the_approved_bundle';
    };

const blobKey = (bundleId: string) => BUNDLE_ID.exec(bundleId)?.[1] ?? null;
const gcsObjectName = (key: string) => `${STORE_NAME}/${key}.json`;

let sharedStorageClient: Storage | null = null;

async function getStorageClient(): Promise<Storage> {
  if (!sharedStorageClient) {
    const { Storage: GcsStorage } = await import('@google-cloud/storage');
    sharedStorageClient = new GcsStorage();
  }
  return sharedStorageClient;
}

function isGcsNotFoundError(error: unknown): boolean {
  const code = (error as { code?: unknown } | null)?.code;
  return code === 404 || code === '404';
}

/** The site's private Google Cloud Storage bundle store. Throws when no bucket is configured. */
export async function gcsTradeStoryBundleBlobs(
  bucketName?: string,
  storageOverride?: Pick<Storage, 'bucket'>
): Promise<TradeStoryBundleBlobs> {
  const resolvedBucket = (
    bucketName ??
    process.env.AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET ??
    ''
  ).trim();
  if (!resolvedBucket) {
    throw new TradeBundleStoreNotConfiguredError();
  }
  const storage = storageOverride ?? (await getStorageClient());
  const bucket = storage.bucket(resolvedBucket);
  return {
    get: async (key) => {
      try {
        const [contents] = await bucket.file(gcsObjectName(key)).download();
        return contents.toString('utf8');
      } catch (error) {
        if (isGcsNotFoundError(error)) return null;
        throw error;
      }
    },
    set: async (key, value) => {
      await bucket.file(gcsObjectName(key)).save(value, {
        resumable: false,
        contentType: 'application/json; charset=utf-8',
        metadata: {
          cacheControl: 'private, max-age=31536000, immutable',
        },
      });
    },
    has: async (key) => {
      const [exists] = await bucket.file(gcsObjectName(key)).exists();
      return exists;
    },
  };
}

/** The stored bundle's JSON text for one approved id, or null when there is none. */
export async function loadStoredTradeStoryBundle(
  approvedId: string,
  environment: TradeStoryBundleStoreEnvironment,
  blobs?: TradeStoryBundleBlobs
): Promise<string | null> {
  const path = environment.AFL_TRADE_STORY_PUBLIC_BUNDLE_PATH?.trim();
  if (path) {
    if (!isAbsolute(path)) return null;
    try {
      return await readFile(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }
  const key = blobKey(approvedId);
  if (key === null) return null;
  const store =
    blobs ?? (await gcsTradeStoryBundleBlobs(environment.AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET));
  return store.get(key);
}

/** Checks whether the approved bundle exists in the store without downloading its full payload. */
export async function hasStoredTradeStoryBundle(
  approvedId: string,
  environment: TradeStoryBundleStoreEnvironment,
  blobs?: TradeStoryBundleBlobs
): Promise<boolean> {
  const path = environment.AFL_TRADE_STORY_PUBLIC_BUNDLE_PATH?.trim();
  if (path) {
    if (!isAbsolute(path)) return false;
    try {
      await access(path);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false;
      throw error;
    }
  }
  const key = blobKey(approvedId);
  if (key === null) return false;
  const store =
    blobs ?? (await gcsTradeStoryBundleBlobs(environment.AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET));
  if (store.has) return store.has(key);
  return (await store.get(key)) !== null;
}

/** Stores an uploaded bundle (JSON, optionally gzipped) if, and only if, it is the approved one. */
export async function storeApprovedTradeStoryBundle(
  body: Uint8Array,
  environment: TradeStoryBundleStoreEnvironment,
  blobs?: TradeStoryBundleBlobs
): Promise<StoreTradeStoryBundleResult> {
  const approvedId = environment.AFL_TRADE_STORY_PUBLIC_BUNDLE_ID?.trim() ?? '';
  const key = blobKey(approvedId);
  if (key === null) return { stored: false, reason: 'no_approved_bundle_id' };
  let text: string;
  let bundleId: string;
  try {
    const gzipped = body[0] === 0x1f && body[1] === 0x8b;
    const bytes = gzipped ? gunzipSync(body, { maxOutputLength: MAXIMUM_BUNDLE_BYTES }) : body;
    if (bytes.byteLength > MAXIMUM_BUNDLE_BYTES)
      return { stored: false, reason: 'not_a_valid_bundle' };
    text = Buffer.from(bytes).toString('utf8');
    bundleId = verifyAflTradeStoryBundle(JSON.parse(text)).bundleId;
  } catch {
    return { stored: false, reason: 'not_a_valid_bundle' };
  }
  if (bundleId !== approvedId) return { stored: false, reason: 'not_the_approved_bundle' };
  const store =
    blobs ?? (await gcsTradeStoryBundleBlobs(environment.AFL_TRADE_STORY_PUBLIC_BUNDLE_BUCKET));
  await store.set(key, text);
  return { stored: true, bundleId, bytes: Buffer.byteLength(text) };
}
