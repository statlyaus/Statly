import { expect, test } from '@playwright/test';

/**
 * The home hero's way in for a club fan (UI audit, 2026-12-03; owner's brief, 2026-12-04): the first
 * screen had no way in to the trades but the nav. A "See your club's trades" menu now sits under the
 * masthead's promise, on the first screen, and choosing a club opens its page.
 */

for (const { width, height } of [
  { width: 390, height: 844 },
  { width: 1280, height: 800 },
]) {
  test(`the club menu is on the first screen at ${width}px and opens a club's page`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const menu = page.getByRole('combobox', { name: 'See your club’s trades' });
    await expect(menu).toBeVisible();
    const box = (await menu.boundingBox())!;
    expect(box.y + box.height, 'the menu ends on the first screen').toBeLessThanOrEqual(height);
    expect(box.height, 'the menu is a full-size tap target').toBeGreaterThanOrEqual(44);

    const geelong = menu.getByRole('option', { name: 'Geelong' });
    await menu.selectOption({ label: 'Geelong' });
    expect(await geelong.getAttribute('value')).toBe('geelong');
    await expect(page).toHaveURL(/\/afl\/trades\/clubs\/geelong$/u);

    // Back on the home page the menu shows its label again, and the same club opens again.
    await page.goBack();
    await expect(menu).toHaveValue('');
    await menu.selectOption({ label: 'Geelong' });
    await expect(page).toHaveURL(/\/afl\/trades\/clubs\/geelong$/u);
  });
}

test.describe('without scripts', () => {
  test.use({ javaScriptEnabled: false });

  test('the menu sends the club to the trades list', async ({ page }) => {
    await page.goto('/');
    await page
      .getByRole('combobox', { name: 'See your club’s trades' })
      .selectOption({ label: 'Geelong' });
    await page.getByRole('button', { name: 'Go' }).click();
    await expect(page).toHaveURL(/\/afl\/trades\?club=geelong$/u);
  });
});
