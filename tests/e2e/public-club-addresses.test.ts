import { readFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { clubSlug } from '@/components/aflTradeStory/tradesListQuery';
import { AFL_TRADE_STORY_CLUB_DISPLAY_NAMES } from '@/server/aflTradeIntelligence/development/tradeStoryBundle';

import { sampleTradeStoryBundle } from '../fixtures/aflTradeStorySampleBundle';

/**
 * Club pages live at the club's name (/afl/trades/clubs/richmond), and the id addresses they first
 * had move there for good, so links already shared keep working.
 */

/**
 * Every club in a trade of the bundle playwright.config.ts serves, as [id, display name]. The bundle
 * also names clubs met only through a pick, which have no page.
 */
function servedClubs(): (readonly [string, string])[] {
  const path = process.env.PLAYWRIGHT_TRADE_BUNDLE_PATH?.trim();
  const bundle = path
    ? (JSON.parse(readFileSync(path, 'utf8')) as ReturnType<typeof sampleTradeStoryBundle>)
    : sampleTradeStoryBundle();
  const traded = new Set(
    bundle.content.structure.content.trades.flatMap((trade) => trade.clubs.map((c) => c.clubId))
  );
  return bundle.content.names.clubs
    .filter(([clubId]) => traded.has(clubId))
    .map(([clubId, name]) => [clubId, AFL_TRADE_STORY_CLUB_DISPLAY_NAMES[name] ?? name] as const);
}

const clubs = servedClubs();
// Geelong is in the sample bundle and the genuine one; Richmond only in the genuine one.
const [clubId, clubName] =
  clubs.find(([, name]) => name === 'Richmond') ?? clubs.find(([, name]) => name === 'Geelong')!;
const address = `/afl/trades/clubs/${clubSlug(clubName)}`;

test.describe('club page addresses', () => {
  test('every club in the bundle answers at its name', async ({ request }) => {
    test.setTimeout(240_000);
    for (const [, name] of clubs) {
      const response = await request.get(`/afl/trades/clubs/${clubSlug(name)}`);
      expect.soft(response.status(), name).toBe(200);
    }
  });

  test('a club page opens at its name', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto(address);
    await expect(page.getByRole('heading', { level: 1 })).toContainText(clubName);
  });

  test('an old id address moves to the name for good', async ({ page, request }) => {
    test.setTimeout(120_000);
    const old = `/afl/trades/clubs/${encodeURIComponent(clubId)}`;
    const response = await request.get(old, { maxRedirects: 0 });
    expect(response.status()).toBe(308);
    expect(new URL(response.headers().location!, 'http://localhost').pathname).toBe(address);

    await page.goto(old);
    await expect(page).toHaveURL(new RegExp(`${address}$`, 'u'));
    await expect(page.getByRole('heading', { level: 1 })).toContainText(clubName);
  });
});
