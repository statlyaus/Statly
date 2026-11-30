import { expect, test } from '@playwright/test';

/**
 * The brand audit skips the trade page head (`[data-collage]`, the story collage exception), but the
 * style guide's 11px text floor still holds there. On a phone the head's year labels shrink, and the
 * "draft" under a draft year once came out at 10.75px.
 */

test.describe('trade page head on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('keeps every word in the head at 11px or larger', async ({ page }) => {
    test.setTimeout(240_000);
    await page.goto('/afl/trades?year=all');
    // Each row links to the list with `trade=<id>`; the trade's own page is /afl/trades/<id>.
    const hrefs = await page
      .locator('section[aria-labelledby="results-heading"] li > a')
      .evaluateAll((links) =>
        links.flatMap((link) => {
          const id = new URL(link.getAttribute('href') ?? '', location.origin).searchParams.get(
            'trade'
          );
          return id ? [`/afl/trades/${encodeURIComponent(id)}`] : [];
        })
      );
    expect(hrefs.length, 'trades on the list').toBeGreaterThan(0);

    // Check trades until one has a draft year in its head, so the smallest label is covered.
    let sawDraft = false;
    for (const href of hrefs.slice(0, 12)) {
      await page.goto(href);
      const head = page.locator('[data-collage]').first();
      await expect(head).toBeVisible();
      const small = await head.evaluate((root) => {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        const found: string[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const parent = node.parentElement;
          const text = node.textContent?.trim();
          if (!parent || !text || parent.closest('[aria-hidden="true"]')) continue;
          const size = Number.parseFloat(getComputedStyle(parent).fontSize);
          if (parent.getClientRects().length > 0 && size < 11) found.push(`${text} (${size}px)`);
        }
        return found;
      });
      expect(small, `${href}: words below 11px`).toEqual([]);
      if ((await head.locator('.tc-stop-year small').count()) > 0) {
        sawDraft = true;
        break;
      }
    }
    expect(sawDraft, 'a trade with a draft year in its head').toBe(true);
  });
});
