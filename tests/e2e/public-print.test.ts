import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { finishAnimations } from './helpers/animations';

/**
 * Paper is white, so a dark section prints white (`@media print` in `src/index.css`). Its words once
 * stayed white with it: the sums on the method page and the links on Fantasy printed blank.
 */
for (const path of ['/afl/trades/method', '/fantasy', '/tipping']) {
  test(`${path} prints words that show on white paper`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.emulateMedia({ media: 'print', reducedMotion: 'reduce' });
    await finishAnimations(page);
    const { violations, incomplete } = await new AxeBuilder({ page })
      .withRules(['color-contrast'])
      .analyze();
    // axe files words the exact colour of their ground under `incomplete`, not `violations`.
    const unreadable = [
      ...violations.flatMap(({ nodes }) => nodes),
      ...incomplete
        .flatMap(({ nodes }) => nodes)
        .filter(({ any }) => any.some(({ data }) => data?.messageKey === 'equalRatio')),
    ];
    expect(unreadable.map(({ target }) => target.join(' '))).toEqual([]);
  });
}

/** Paper cannot scroll, so a row that scrolls sideways on screen must fit the page or wrap. */
for (const path of [
  '/afl',
  '/afl/stories/jeremy-cameron',
  '/afl/trades/clubs/geelong',
  '/afl/trades/trade%3A2021-gee-wbd',
]) {
  test(`${path} prints every sideways row whole, with its jumpers`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    // Before any scroll: a page printed from the top once left out jumpers further down.
    await expect
      .poll(() =>
        page
          .locator('img[src*="/brand/jumpers/"]')
          .evaluateAll(
            (images) => images.filter((image) => !(image as HTMLImageElement).naturalWidth).length
          )
      )
      .toBe(0);
    // A4 portrait less 10mm margins, in CSS pixels.
    await page.setViewportSize({ width: 718, height: 1047 });
    await page.emulateMedia({ media: 'print', reducedMotion: 'reduce' });
    const cut = await page
      .locator('main *')
      .evaluateAll((elements) =>
        elements
          .filter(
            (element) =>
              /auto|scroll/u.test(getComputedStyle(element).overflowX) &&
              element.scrollWidth > element.clientWidth + 1
          )
          .map(
            ({ className, scrollWidth, clientWidth }) =>
              `${className}: ${scrollWidth}px in ${clientWidth}px`
          )
      );
    expect(cut).toEqual([]);
    // A row that prints without scrolling must also end inside the page.
    const past = await page
      .locator('.sc-line, .tc-band, [aria-current="step"]')
      .evaluateAll(
        (rows) => rows.filter((row) => row.getBoundingClientRect().right > innerWidth).length
      );
    expect(past).toBe(0);
  });
}
