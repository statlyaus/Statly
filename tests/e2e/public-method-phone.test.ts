import { expect, test } from '@playwright/test';

/**
 * The method page on a phone (UI audit, 2026-12-03): the five season chips once wrapped four and
 * one, leaving the last season alone on a row, and the source numbers were 7px targets.
 */

for (const width of [320, 360]) {
  test.describe(`method page on a ${width}px phone`, () => {
    test.use({ viewport: { width, height: 780 } });

    test('keeps the season chips on one row and the page inside the screen', async ({ page }) => {
      await page.goto('/afl/trades/method');
      const chips = page.getByRole('group', { name: 'Dawson’s season' }).getByRole('button');
      expect(await chips.count(), 'the page offers several seasons').toBeGreaterThan(1);
      const tops = await chips.evaluateAll((buttons) =>
        buttons.map((button) => Math.round(button.getBoundingClientRect().top))
      );
      expect(new Set(tops).size, 'rows the season chips take').toBe(1);
      // The highest season in the competition once pushed its label off the screen in 2024.
      for (const chip of await chips.all()) {
        await chip.click();
        await expect(chip).toHaveAttribute('aria-pressed', 'true');
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(
          sideways,
          `page scrolls sideways by, ${await chip.textContent()}`
        ).toBeLessThanOrEqual(0);
      }
    });
  });
}

test.describe('method page source numbers on a phone', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('gives a lone source number a hit area bigger than its text', async ({ page }) => {
    await page.goto('/afl/trades/method');
    const single = page.getByRole('link', { name: 'Source 4' });
    await single.scrollIntoViewIfNeeded();
    const reach = await single.evaluate((link) => {
      const box = link.getBoundingClientRect();
      const x = box.left + box.width / 2;
      const y = box.top + box.height / 2;
      return [
        [x - 11, y],
        [x + 11, y],
        [x, y - 11],
        [x, y + 11],
      ].map(([px, py]) => link.contains(document.elementFromPoint(px!, py!)));
    });
    expect(reach, 'points 11px out from a lone number land on its link').toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  test('never covers one source number with another', async ({ page }) => {
    await page.goto('/afl/trades/method');
    const own = await page.getByRole('link', { name: /^Source \d$/u }).evaluateAll((links) =>
      links.map((link) => {
        link.scrollIntoView({ block: 'center' });
        const box = link.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return link.contains(hit);
      })
    );
    expect(own.length, 'source numbers on the page').toBeGreaterThan(5);
    expect(own, 'the centre of each number opens its own source').toEqual(own.map(() => true));
  });
});
