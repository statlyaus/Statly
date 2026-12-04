import { expect, test } from '@playwright/test';

/**
 * The club badges under the front page hero (owner, 2026-12-04): each opens that club's trades, and
 * all 18 fit the narrowest phone without the page scrolling sideways (WCAG 2.2 1.4.10 at 320px). The
 * sample bundle the browser tests serve has fewer clubs than the real site, so the test copies the
 * last badge until the row holds 18.
 */
for (const width of [320, 1280]) {
  test.describe(`front page club badges at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('18 badges fit, each at least 44px tall, and a badge opens its club', async ({ page }) => {
      await page.goto('/');
      const row = page.getByRole('navigation', { name: 'See your club’s trades' });
      const links = row.getByRole('link');
      await expect(links.first()).toBeVisible();
      const first = await links.first().getAttribute('href');

      await links.last().evaluate((last) => {
        const list = last.closest('ul')!;
        while (list.children.length < 18) list.appendChild(list.lastElementChild!.cloneNode(true));
      });
      await expect(links).toHaveCount(18);
      for (const box of await links.evaluateAll((all) =>
        all.map((link) => link.getBoundingClientRect().height)
      ))
        expect(box).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width
      );

      await links.first().click();
      await expect(page).toHaveURL(new RegExp(`${first}$`));
    });
  });
}
