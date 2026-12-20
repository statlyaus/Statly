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

      // Clone after hydration; if hydration strips pre-hydration clones, toPass re-applies them.
      await expect(async () => {
        const total = await years.last().evaluate((last, labels) => {
          const row = last.parentElement!;
          const have = new Set([...row.children].map((child) => child.textContent?.trim()));
          for (const label of labels) {
            if (have.has(label)) continue;
            const copy = last.cloneNode(true) as HTMLElement;
            copy.textContent = label;
            row.appendChild(copy);
            have.add(label);
          }
          return have.size;
        }, REAL_YEARS);
        await expect(years).toHaveCount(total, { timeout: 2_000 });
      }).toPass({ timeout: 15_000 });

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
