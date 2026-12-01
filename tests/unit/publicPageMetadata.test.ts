import type { Metadata } from 'next';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createAflTradeStoryBundleSource } from '@/server/aflTradeIntelligence/development/tradeStoryBundle';

import { sampleTradeStoryBundle } from '../fixtures/aflTradeStorySampleBundle';

/**
 * Every indexable public page names one canonical address (its own path, never a filtered copy)
 * and a share card. Paths resolve against the root layout's `metadataBase`.
 */

const { loadStory, listStories, loadClubChains } = vi.hoisted(() => ({
  loadStory: vi.fn(),
  listStories: vi.fn(),
  loadClubChains: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('next/font/google', () => {
  const font = () => ({ className: 'font', variable: 'font' });
  return {
    Geist: font,
    Saira: font,
    Caveat: font,
    Permanent_Marker: font,
    Newsreader: font,
    Oswald: font,
  };
});
vi.mock('@/server/aflTradeIntelligence/publication/publicTradeStoryReads', () => ({
  publicTradeStoryReads: { loadStory, listStories, loadClubChains },
}));

import { metadata as rootMetadata } from '@/app/layout';
import { metadata as homeMetadata } from '@/app/(public)/page';
import { generateMetadata as tradesMetadata } from '@/app/(public)/afl/trades/page';
import { metadata as methodMetadata } from '@/app/(public)/afl/trades/method/page';
import { generateMetadata as managersMetadata } from '@/app/(public)/afl/trades/general-managers/page';
import { generateMetadata as tradeMetadata } from '@/app/(public)/afl/trades/[tradeId]/page';
import { generateMetadata as clubMetadata } from '@/app/(public)/afl/trades/clubs/[clubId]/page';
import { metadata as cameronMetadata } from '@/app/(public)/afl/stories/jeremy-cameron/page';
import { metadata as privacyMetadata } from '@/app/(public)/privacy/page';
import { metadata as termsMetadata } from '@/app/(public)/terms/page';
import { metadata as deletionMetadata } from '@/app/(public)/data-deletion/page';
import { SITE_ORIGIN } from '@/app/siteMetadata';

const source = createAflTradeStoryBundleSource(sampleTradeStoryBundle(), { audience: 'public' });
const first = source.list().stories[0]!;
const clubId = first.clubIds[0]!;
const available = <T>(value: T) => ({ available: true as const, value });
const params = <T>(value: T) => ({ params: Promise.resolve(value) });

beforeEach(() => {
  listStories.mockResolvedValue(available(source.list()));
  loadStory.mockImplementation(async (id: string) => available(source.load(id)));
  loadClubChains.mockImplementation(async (id: string) => available(source.loadClub(id)));
});

async function everyPage(): Promise<[string, Metadata][]> {
  return [
    ['/', homeMetadata],
    ['/afl/trades', await tradesMetadata()],
    ['/afl/trades/method', methodMetadata],
    ['/afl/trades/general-managers', await managersMetadata()],
    [
      `/afl/trades/${encodeURIComponent(first.tradeId)}`,
      await tradeMetadata(params({ tradeId: first.tradeId })),
    ],
    [`/afl/trades/clubs/${encodeURIComponent(clubId)}`, await clubMetadata(params({ clubId }))],
    ['/afl/stories/jeremy-cameron', cameronMetadata],
    ['/privacy', privacyMetadata],
    ['/terms', termsMetadata],
    ['/data-deletion', deletionMetadata],
  ];
}

describe('public page metadata', () => {
  it('resolves page paths against the public site', () => {
    expect(rootMetadata.metadataBase?.toString()).toBe(`${SITE_ORIGIN}/`);
    // A canonical here would make every page point at the home page.
    expect(rootMetadata.alternates).toBeUndefined();
  });

  it('gives every public page exactly one canonical address, its own path', async () => {
    for (const [path, metadata] of await everyPage()) {
      expect(metadata.alternates, path).toEqual({ canonical: path });
    }
  });

  it('gives every public page a share card with its title, description and address', async () => {
    for (const [path, metadata] of await everyPage()) {
      expect(metadata.openGraph, path).toMatchObject({
        title: metadata.title,
        description: metadata.description,
        url: path,
        siteName: 'Statly',
      });
      expect(metadata.twitter, path).toMatchObject({
        title: metadata.title,
        description: metadata.description,
      });
    }
  });

  it('points the filtered trade list at the list itself', async () => {
    expect((await tradesMetadata()).alternates).toEqual({ canonical: '/afl/trades' });
  });

  it('shows the trade share card image on a trade page, and text cards elsewhere', async () => {
    const trade = await tradeMetadata(params({ tradeId: first.tradeId }));
    const image = `/afl/trades/${encodeURIComponent(first.tradeId)}/share-card`;
    expect(trade.openGraph).toMatchObject({ type: 'article', images: [{ url: image }] });
    expect(trade.twitter).toMatchObject({ card: 'summary_large_image', images: [{ url: image }] });
    expect(homeMetadata.twitter).toMatchObject({ card: 'summary' });
    expect(homeMetadata.openGraph).toMatchObject({ type: 'website' });
    expect(cameronMetadata.openGraph).toMatchObject({ type: 'article' });
  });

  it('names no canonical for a trade or club the bundle does not hold', async () => {
    loadStory.mockResolvedValue(available(null));
    loadClubChains.mockResolvedValue(available(null));
    expect((await tradeMetadata(params({ tradeId: 'missing' }))).alternates).toBeUndefined();
    expect((await clubMetadata(params({ clubId: 'missing' }))).alternates).toBeUndefined();
  });
});
