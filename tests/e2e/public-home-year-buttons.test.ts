import { expect, test } from '@playwright/test';

/**
 * The trade ladder's year buttons on the front page are big enough to tap on a phone (44 by 44 CSS
 * pixels), and making them that big does not push the page sideways on the narrowest phones (WCAG 2.2
 * 1.4.10 reflow at 320px).
 *
 * The sample bundle the browser tests serve has two trade years; the real site has eight (2019 to
 * 2026). The test copies the last year button until the strip holds eight, so the layout is checked
 * with as many buttons as the real site shows.
 */

const REAL_YEARS = ['2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'];

for (const width of [320, 390]) {
  test.describe(`front page year buttons at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } });

    test('every year button is at least 44 by 44 and the page does not scroll sideways', async ({
      page,
    }) => {
      await page.goto('/afl');
      const strip = page.getByRole('group', { name: 'Trade years' });
      const years = strip.getByRole('button', { name: /^\d{4}$/ });
      await expect(years.first()).toBeVisible();

      // Copy buttons only once React runs the strip: a year answers a tap. Copies added before that
      // break hydration, so React swaps in a new strip and the measured buttons are off the page.
      const firstYear = years.first();
      await expect(async () => {
        if ((await firstYear.getAttribute('aria-pressed')) !== 'true') await firstYear.click();
        await expect(firstYear).toHaveAttribute('aria-pressed', 'true', { timeout: 1_000 });
      }).toPass({ timeout: 15_000 });
      await strip.getByRole('button', { name: 'All years' }).click();
      await expect(firstYear).toHaveAttribute('aria-pressed', 'false');

      await years.last().evaluate((last, labels) => {
        const row = last.parentElement!;
        const have = new Set([...row.children].map((child) => child.textContent?.trim()));
        for (const label of labels) {
          if (have.has(label)) continue;
          const copy = last.cloneNode(true) as HTMLElement;
          copy.textContent = label;
          row.appendChild(copy);
        }
      }, REAL_YEARS);

      const sizes = await years.evaluateAll((buttons) =>
        buttons.map((button) => {
          const box = button.getBoundingClientRect();
          return {
            year: button.textContent?.trim(),
            width: box.width,
            height: box.height,
            inView: box.left >= 0 && box.right <= document.documentElement.clientWidth,
          };
        })
      );
      expect(sizes, 'year buttons measured').toHaveLength(REAL_YEARS.length);
      for (const { year, width: w, height: h, inView } of sizes) {
        expect.soft(w, `${year} width`).toBeGreaterThanOrEqual(44);
        expect.soft(h, `${year} height`).toBeGreaterThanOrEqual(44);
        expect.soft(inView, `${year} on screen, not scrolled out of the strip`).toBe(true);
      }
      const hidden = await years
        .first()
        .evaluate((first) => first.parentElement!.scrollWidth - first.parentElement!.clientWidth);
      expect.soft(hidden, 'the strip hides years sideways by').toBeLessThanOrEqual(0);

      const sideways = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect.soft(sideways, 'page scrolls sideways by').toBeLessThanOrEqual(0);
    });
  });
}
