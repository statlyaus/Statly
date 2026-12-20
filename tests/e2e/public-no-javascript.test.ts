import { expect, test } from '@playwright/test';

/**
 * The public pages are rendered on the server, so they must read without JavaScript. A loading
 * screen at the app root once wrapped them: the server sent a spinner and hid the page behind it
 * until a script swapped them, so with scripts off every public page was a spinner.
 */

test.describe('public pages with JavaScript off', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 1280, height: 900 } });

  for (const [path, heading] of [
    ['/', /afl trades, fantasy and tipping/iu],
    ['/afl', /footy goes to market/iu],
    ['/afl/trades', /AFL trades, valued/u],
    ['/afl/trades/method', /How Statly values trades/u],
  ] as const) {
    test(`shows ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
      await expect(page.getByRole('status', { name: /Loading the page/u })).toHaveCount(0);
    });
  }
});
