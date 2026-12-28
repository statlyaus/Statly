import { PrismaClient } from '@prisma/client';
import { expect, test } from '@playwright/test';

import { E2E_BOT_MEMBER_ID, E2E_BOT_USER_ID, E2E_LEAGUE_ID, E2E_SEASON_ID } from './global.setup';
import { authenticateAsDevelopmentUser, collectRuntimeErrors } from './helpers/devAuth';

const ID_PREFIX = 'e2e-activity-';
const prisma = new PrismaClient();

async function removeActivity(): Promise<void> {
  await prisma.socialMessage.deleteMany({
    where: { leagueId: E2E_LEAGUE_ID, id: { startsWith: ID_PREFIX } },
  });
}

test.beforeEach(async () => {
  await removeActivity();
  const start = Date.now() - 3 * 60 * 60 * 1000;
  await prisma.socialMessage.createMany({
    data: Array.from({ length: 90 }, (_, index) => ({
      id: `${ID_PREFIX}${index + 1}`,
      leagueId: E2E_LEAGUE_ID,
      seasonId: E2E_SEASON_ID,
      authorUserId: E2E_BOT_USER_ID,
      authorMemberId: E2E_BOT_MEMBER_ID,
      type: 'SYSTEM' as const,
      content: `Activity number ${index + 1}`,
      createdAt: new Date(start + index * 60_000),
    })),
  });
});

test.afterAll(async () => {
  await removeActivity();
  await prisma.$disconnect();
});

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 844 },
]) {
  for (const readsOn of [false, true]) {
    test(`league activity keeps the reader's place at ${viewport.width}px when an earlier page lands${
      readsOn ? ' after they scrolled on' : ''
    }`, async ({ page }) => {
      const runtimeErrors = collectRuntimeErrors(page);
      await page.setViewportSize(viewport);
      await authenticateAsDevelopmentUser(page);

      let releaseEarlierPage = (): void => {};
      const earlierPageHeld = new Promise<void>((resolve) => {
        releaseEarlierPage = resolve;
      });
      await page.route(/\/social\/activity\?.*cursor=/, async (route) => {
        await earlierPageHeld;
        await route.continue();
      });

      await page.goto(`/leagues/${E2E_LEAGUE_ID}/social?view=activity`);
      const item = (number: number) => page.getByText(`Activity number ${number}`, { exact: true });
      const top = async (number: number) => (await item(number).boundingBox())?.y ?? Number.NaN;
      // It opens at the newest item: only the page around the list moves here, never the list.
      await expect(item(90)).toBeAttached();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await expect(item(90)).toBeInViewport();

      await page.getByRole('button', { name: 'Load earlier activity' }).click();
      await expect(page.getByRole('button', { name: 'Loading…' })).toBeDisabled();
      if (readsOn) {
        const start = await top(43);
        await item(43).hover();
        await page.mouse.wheel(0, 250);
        await expect.poll(async () => start - (await top(43))).toBeGreaterThan(200);
      }
      const before = await top(43);

      releaseEarlierPage();
      await expect(item(1)).toBeAttached();
      await expect.poll(async () => Math.abs((await top(43)) - before)).toBeLessThan(5);
      expect(runtimeErrors).toEqual([]);
    });
  }
}
