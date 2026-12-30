import { expect, test } from '@playwright/test';

import { authenticateAsDevelopmentUser } from './helpers/devAuth';
import { E2E_LEAGUE_ID } from './global.setup';

const leagueId = process.env.STATLY_E2E_LEAGUE_ID ?? E2E_LEAGUE_ID;

// The filters wrap onto more rows as the window narrows. They once took the panel's whole height at
// tablet and small laptop widths, so a search found the player and showed nothing.
for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1000, height: 684 },
  { width: 768, height: 1024 },
]) {
  test(`searching players shows the match at ${viewport.width}px wide`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await authenticateAsDevelopmentUser(page);
    await page.goto(`/leagues/${leagueId}?tab=players`);

    const table = page.getByRole('table', { name: 'Available draft players' });
    await expect(table).toBeVisible();
    const row = table.getByRole('row').filter({ hasText: 'Zach Merrett' });
    // A search typed before the page's script has loaded does nothing, so it is tried again.
    await expect(async () => {
      await page.getByRole('searchbox', { name: 'Search players' }).last().fill('merrett');
      await expect(page.getByText('Showing 1 of')).toBeVisible({ timeout: 2_000 });
    }).toPass();

    await row.scrollIntoViewIfNeeded();
    const list = await table.evaluate((element) => element.parentElement?.clientHeight ?? 0);
    expect(list).toBeGreaterThan(300);

    // Opens only if the name is really on screen and nothing covers it.
    await row
      .getByRole('button', { name: /Zach Merrett/ })
      .first()
      .click();
    await expect(page.getByRole('dialog')).toContainText('Zach Merrett');
  });
}
