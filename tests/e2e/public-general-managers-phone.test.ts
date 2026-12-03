import { expect, test } from '@playwright/test';

/**
 * The general managers table reads cleanly on a phone (390px): every column header and every
 * manager's name sits on one line, and the page does not scroll sideways.
 */

test.use({ viewport: { width: 390, height: 844 } });

test('the general managers table keeps headers and names on one line at 390px', async ({
  page,
}) => {
  await page.goto('/afl/trades/general-managers');
  await expect(page.getByRole('table')).toBeVisible();

  const wrapped = await page.evaluate(() => {
    /** How many lines an element's visible text takes, from the tops of its text boxes. */
    const lines = (element: Element) => {
      const tops = new Set<number>();
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim() || node.parentElement?.closest('.sr-only')) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        for (const box of range.getClientRects()) {
          if (box.width > 0) tops.add(Math.round(box.top));
        }
      }
      return tops.size;
    };
    const cells = [
      ...document.querySelectorAll('table thead th'),
      ...document.querySelectorAll('table tbody th[scope="row"]'),
    ].filter((cell) => cell.getBoundingClientRect().width > 0);
    return cells
      .filter((cell) => lines(cell) > 1)
      .map((cell) => cell.textContent?.trim().slice(0, 30));
  });
  expect.soft(wrapped, 'cells that wrap onto a second line').toEqual([]);

  const sideways = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect.soft(sideways, 'scrolls sideways by').toBe(0);
});
