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
    const runtimeErrors = collectRuntimeErrors(page);
    await page.setViewportSize(viewport);
    await authenticateAsDevelopmentUser(page);

    await page.goto(`/leagues/${leagueId}`);

    await expect(
      page.getByRole('heading', { level: 1, name: 'Test AFL Champions League' })
    ).toBeVisible();
    await expect(page.getByText('Draft completed', { exact: true })).toBeVisible();
    // The league header names your team and role on one line.
    await expect(page.getByText('Your team · Commissioner', { exact: true })).toBeVisible();

    const teams = page.getByRole('list', { name: 'League teams' });
    const currentTeam = teams.getByRole('listitem').filter({ hasText: 'Robbo Rockers' });
    await expect(currentTeam.getByText('Your team', { exact: true })).toBeVisible();

    const leagueNavigation = page.getByRole('navigation', { name: 'League sections' });
    const sectionSelect = leagueNavigation.getByRole('combobox', { name: 'League section' });
    const overview = leagueNavigation.getByRole('button', { name: 'Overview' });
    const leagueSettings = leagueNavigation.getByRole('button', { name: 'League settings' });

    await expect(leagueNavigation).toBeVisible();
    await expectNoPageLevelHorizontalOverflow(page);

    if (viewport.width < 768) {
      await expect(sectionSelect).toBeVisible();
      await expect(sectionSelect).toHaveValue('overview');
      await expect(overview).toBeHidden();

      await sectionSelect.selectOption('league-settings');
    } else {
      await expect(sectionSelect).toBeHidden();
      await expect(overview).toBeVisible();
      await expect(overview).toHaveAttribute('aria-current', 'page');

      for (const groupName of ['Play', 'League', 'Social', 'Settings']) {
        await expect(
          leagueNavigation.getByRole('group', { name: `${groupName} sections` })
        ).toBeVisible();
      }

      const navigationItems = leagueNavigation
        .getByRole('button')
        .or(leagueNavigation.getByRole('link'));
      await overview.focus();
      const itemCount = await navigationItems.count();
      for (let index = 1; index < itemCount; index += 1) {
        await page.keyboard.press('Tab');
      }

      await expect(leagueSettings).toBeFocused();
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

      const hasVisibleFocusIndicator = await leagueSettings.evaluate((element) => {
        const style = window.getComputedStyle(element);
        return style.outlineStyle !== 'none' || style.boxShadow !== 'none';
      });
      expect(hasVisibleFocusIndicator).toBe(true);

      await page.keyboard.press('Enter');
    }

    await expect(page).toHaveURL(new RegExp(`/leagues/${leagueId}\\?tab=league-settings$`));
    if (viewport.width < 768) {
      await expect(sectionSelect).toHaveValue('league-settings');
    } else {
      await expect(leagueSettings).toHaveAttribute('aria-current', 'page');
    }
    await expect(page.getByRole('heading', { name: 'League settings' })).toBeVisible();
    await expectNoPageLevelHorizontalOverflow(page);
    await expectNoAppErrorBoundary(page);
    expect(runtimeErrors).toEqual([]);
  });
}
