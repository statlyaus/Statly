import { expect, test, type Page } from '@playwright/test';

/**
 * Reflow on the narrowest phones (WCAG 2.2 1.4.10): the trade list, a club's trades and the general
 * managers ladder fit the screen at 320px, with nothing running past the right edge and no sideways
 * scroll of the page.
 */

async function sidewaysScroll(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
}

/** Visible elements under `main` and the filter form whose right edge passes the screen's. */
async function pastTheEdge(page: Page) {
  return page.evaluate(() => {
    const width = document.documentElement.clientWidth;
    return [...document.querySelectorAll('main *, form[aria-label="Filter the trades"] *')]
      .filter((element) => {
        const box = element.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && box.right > width + 0.5;
      })
      .map(
        (element) =>
          `${element.tagName.toLowerCase()} "${element.textContent?.trim().slice(0, 30)}"`
      )
      .slice(0, 5);
  });
}

for (const width of [320, 390]) {
  test.describe(`public trade pages reflow at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('the trade list and a club’s trades fit the screen', async ({ page }) => {
      await page.goto('/afl/trades');
      const club = await page
        .locator(
          'form[aria-label="Filter the trades"] select[name="club"] option[value]:not([value=""])'
        )
        .first()
        .getAttribute('value');
      expect(club, 'a club in the filter').toBeTruthy();

      for (const path of [
        '/afl/trades',
        '/afl/trades?year=all',
        `/afl/trades?club=${club}&year=all`,
      ]) {
        await test.step(path, async () => {
          await page.goto(path);
          expect.soft(await sidewaysScroll(page), `${path} scrolls sideways by`).toBe(0);
          expect.soft(await pastTheEdge(page), `${path} runs past the edge`).toEqual([]);
        });
      }
    });

    test('the general managers ladder fits the screen', async ({ page }) => {
      await page.goto('/afl/trades/general-managers');
      await expect(page.getByRole('table')).toBeVisible();
      expect.soft(await sidewaysScroll(page), 'scrolls sideways by').toBe(0);
      expect.soft(await pastTheEdge(page), 'runs past the edge').toEqual([]);
    });
  });
}
