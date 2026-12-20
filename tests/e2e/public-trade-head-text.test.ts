import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * The brand audit and the axe check skip the trade page head (`[data-collage]`, the story collage
 * exception), but the style guide's 11px text floor and WCAG contrast still hold there. On a phone the
 * head's year labels shrink, and the "draft" under a draft year once came out at 10.75px.
 */

/** Each trade's own page, from the full trade list. */
async function tradePages(page: Page): Promise<string[]> {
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
  return hrefs;
}

/** axe's contrast rule on the collage's small labels only, one line per failing element. */
async function labelContrast(page: Page, labels: string): Promise<string[]> {
  if ((await page.locator(labels).count()) === 0) return [];
  const { violations } = await new AxeBuilder({ page })
    .include(labels)
    .withRules(['color-contrast'])
    .analyze();
  return violations.flatMap((violation) =>
    violation.nodes.map((node) => {
      const data = node.any[0]?.data as
        { fgColor?: string; bgColor?: string; contrastRatio?: number } | undefined;
      return `${node.target.join(' ')} (${data?.fgColor} on ${data?.bgColor}, ${data?.contrastRatio})`;
    })
  );
}

test.describe('trade page head on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('keeps every word in the head at 11px or larger', async ({ page }) => {
    test.setTimeout(240_000);
    const hrefs = await tradePages(page);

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

// The year labels sit on club colours and the home slip labels on paper; both are small text, so they
// need 4.5:1 (UI audit 6). tests/unit/designContrast.test.ts covers every club; this checks the paint.
test('the collage labels meet WCAG contrast on the home page and trade heads', async ({ page }) => {
  test.setTimeout(240_000);
  const hrefs = await tradePages(page);

  await page.goto('/afl');
  await expect(page.locator('.mh-slip-label').first()).toBeVisible();
  expect(await labelContrast(page, '.mh-slip-label'), '/afl (slip labels)').toEqual([]);

  let sawDraft = false;
  for (const href of hrefs.slice(0, 12)) {
    await page.goto(href);
    await expect(page.locator('[data-collage]').first()).toBeVisible();
    expect.soft(await labelContrast(page, '.tc-stop-year'), `${href} (year labels)`).toEqual([]);
    sawDraft ||= (await page.locator('.tc-stop-year small').count()) > 0;
  }
  expect(sawDraft, 'a trade with a draft year in its head').toBe(true);
});
