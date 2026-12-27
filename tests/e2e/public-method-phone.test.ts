import { expect, test } from '@playwright/test';

/**
 * The method page on a phone (UI audit, 2026-12-03): the five season chips once wrapped four and
 * one, leaving the last season alone on a row, the footer broke "Step 1 of 18" over two lines, and
 * the footnote numbers were 7px targets.
 */

for (const width of [320, 360]) {
  test.describe(`method page on a ${width}px phone`, () => {
    test.use({ viewport: { width, height: 780 } });

    test('keeps the season chips on one row and the footer on one line', async ({ page }) => {
      await page.goto('/afl/trades/method');
      const chips = page.getByRole('group', { name: 'Season to follow' }).getByRole('button');
      expect(await chips.count(), 'the page offers several seasons').toBeGreaterThan(1);
      const tops = await chips.evaluateAll((buttons) =>
        buttons.map((button) => Math.round(button.getBoundingClientRect().top))
      );
      expect(new Set(tops).size, 'rows the season chips take').toBe(1);

      const footer = page.getByText(/^Step \d+ of \d+/u).locator('..');
      const check = async (where: string) => {
        // Lines each item's visible text takes, from the tops of its text boxes.
        const lines = await footer.evaluate((row) =>
          [...row.children].map((item) => {
            const tops = new Set<number>();
            const walker = document.createTreeWalker(item, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only')) continue;
              const range = document.createRange();
              range.selectNodeContents(node);
              for (const box of range.getClientRects())
                if (box.width > 0) tops.add(Math.round(box.top));
            }
            return tops.size;
          })
        );
        expect(lines, `lines each footer item takes, ${where}`).toEqual(lines.map(() => 1));
        const sideways = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth
        );
        expect(sideways, `page scrolls sideways by, ${where}`).toBeLessThanOrEqual(0);
      };
      await check('on the first step');
      const steps = Number(
        (await page.getByText(/^Step 1 of \d+/u).textContent())!.match(/of (\d+)/u)![1]
      );
      for (let i = 1; i < steps; i++) await page.keyboard.press('ArrowRight');
      await expect(page.getByText(new RegExp(`^Step ${steps} of ${steps}`, 'u'))).toBeVisible();
      await check('on the last step');
    });
  });
}

test.describe('method page footnotes on a phone', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('gives a lone footnote number a hit area bigger than its text', async ({ page }) => {
    await page.goto('/afl/trades/method');
    const single = page.getByRole('link', { name: /^Reference \d$/u }).first();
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

  test('gives each footnote number in a group its own hit area', async ({ page }) => {
    // Step 9, "Dawson's attack", cites [1][2][4] together. A fresh load of its address, because arrow
    // keys pressed before the page has hydrated are lost.
    await page.goto('/afl/trades/method#step-9');
    const group = page
      .locator('sup')
      .filter({ has: page.getByRole('link', { name: 'Reference 4' }) });
    await expect(group.getByRole('link', { name: 'Reference 4' })).toBeVisible();
    const own = await group.getByRole('link').evaluateAll((links) =>
      links.map((link) => {
        const box = link.getBoundingClientRect();
        const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        return link.contains(hit);
      })
    );
    expect(own.length, 'numbers in the group').toBeGreaterThan(1);
    expect(own, 'the centre of each number opens its own reference').toEqual(own.map(() => true));
  });
});
