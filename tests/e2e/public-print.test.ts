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
