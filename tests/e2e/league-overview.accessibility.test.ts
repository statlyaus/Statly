import { expect, test } from '@playwright/test';

import {
  authenticateAsDevelopmentUser,
  collectRuntimeErrors,
  expectNoAppErrorBoundary,
  expectNoPageLevelHorizontalOverflow,
} from './helpers/devAuth';
import { E2E_LEAGUE_ID } from './global.setup';

const leagueId = E2E_LEAGUE_ID;

for (const viewport of [
  { width: 390, height: 844 },
  { width: 768, height: 900 },
]) {
  test(`league overview navigation remains accessible at ${viewport.width}px`, async ({ page }) => {
    const isPhone = viewport.width < 768;
    const runtimeErrors = collectRuntimeErrors(page);
    await page.setViewportSize(viewport);
    await authenticateAsDevelopmentUser(page);

    await page.goto(`/leagues/${leagueId}`);

    await expect(
      page.getByRole('heading', { level: 1, name: 'Test AFL Champions League' })
    ).toBeVisible();
    await expect(page.getByText('Draft completed', { exact: true })).toBeVisible();
    // The league header names your team and role on one line.
    await expect(
      page.getByText(isPhone ? 'Robbo Rockers · Commissioner' : 'Your team · Commissioner', {
        exact: true,
      })
    ).toBeVisible();

    const teams = page.getByRole('list', { name: 'League teams' });
    const currentTeam = teams.getByRole('listitem').filter({ hasText: 'Robbo Rockers' });
    await expect(currentTeam.getByText('Your team', { exact: true })).toBeVisible();

    // A bar along the bottom on phones, a tab strip under the league name from 768px.
    const leagueNavigation = page.getByRole('navigation', {
      name: isPhone ? 'League tabs' : 'League sections',
    });
    const overview = leagueNavigation.getByRole('button', { name: 'Overview' });
    const moreButton = leagueNavigation.getByRole('button', { name: /^More/ });

    await expect(leagueNavigation).toBeVisible();
    await expectNoPageLevelHorizontalOverflow(page);

    if (isPhone) {
      await expect(overview).toHaveAttribute('aria-current', 'page');
      await expect(leagueNavigation.getByRole('button')).toHaveCount(5);

      await moreButton.click();
      const sheet = page.getByRole('dialog', { name: 'More' });
      await sheet.getByRole('button', { name: 'League settings' }).click();
      await expect(sheet).toBeHidden();
    } else {
      await expect(overview).toBeVisible();
      await expect(overview).toHaveAttribute('aria-current', 'page');

      const navigationItems = leagueNavigation
        .getByRole('button')
        .or(leagueNavigation.getByRole('link'));
      const itemCount = await navigationItems.count();
      // At most 6 primary tabs plus the More menu trigger.
      expect(itemCount).toBeLessThanOrEqual(7);

      await overview.focus();
      for (let index = 1; index < itemCount; index += 1) {
        await page.keyboard.press('Tab');
      }

      await expect(moreButton).toBeFocused();
      await expect
        .poll(() =>
          leagueNavigation.evaluate((element) => {
            const activeElement = document.activeElement;
            if (!(activeElement instanceof HTMLElement)) return false;

            const navigationBox = element.getBoundingClientRect();
            const activeBox = activeElement.getBoundingClientRect();
            return (
              element.contains(activeElement) &&
              activeBox.left >= navigationBox.left &&
              activeBox.right <= navigationBox.right
            );
          })
        )
        .toBe(true);

      const hasVisibleFocusIndicator = await moreButton.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return style.outlineStyle !== 'none' || style.boxShadow !== 'none';
      });
      expect(hasVisibleFocusIndicator).toBe(true);

      await page.keyboard.press('Enter');
      const leagueSettingsItem = page.getByRole('menuitem', { name: 'League settings' });
      await expect(leagueSettingsItem).toBeVisible();
      await leagueSettingsItem.click();
    }

    await expect(page).toHaveURL(new RegExp(`/leagues/${leagueId}\\?tab=league-settings$`));
    if (isPhone) {
      await expect(moreButton).toHaveAttribute('aria-current', 'page');
    } else {
      await expect(
        leagueNavigation.getByRole('button', { name: /More: League settings/ })
      ).toHaveAttribute('aria-current', 'page');
    }
    await expect(page.getByRole('heading', { name: 'League settings' })).toBeVisible();
    await expectNoPageLevelHorizontalOverflow(page);
    await expectNoAppErrorBoundary(page);
    expect(runtimeErrors).toEqual([]);
  });
}
