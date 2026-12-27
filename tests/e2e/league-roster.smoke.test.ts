import { expect, test } from '@playwright/test';

import {
  authenticateAsDevelopmentUser,
  collectRuntimeErrors,
  expectNoAppErrorBoundary,
} from './helpers/devAuth';
import { E2E_LEAGUE_ID } from './global.setup';

const leagueId = process.env.STATLY_E2E_LEAGUE_ID ?? E2E_LEAGUE_ID;

test('old roster links open My Team with the squad and the round lineup', async ({ page }) => {
  const runtimeErrors = collectRuntimeErrors(page);
  await authenticateAsDevelopmentUser(page);
  await page.goto(`/leagues/${leagueId}?tab=roster`);

  await expect(page.getByRole('heading', { level: 2, name: 'My team' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'My Team' })).toHaveAttribute(
    'aria-current',
    'page'
  );
  await expect(page.getByRole('button', { name: 'My Roster' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Optimize' })).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Lineup readiness' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { level: 2, name: 'My team' })).toBeVisible();
  await expectNoAppErrorBoundary(page);
  expect(runtimeErrors).toEqual([]);
});

test('Back and the league switcher ask before losing an unconfirmed lineup', async ({ page }) => {
  await authenticateAsDevelopmentUser(page);
  await page.goto(`/leagues/${leagueId}`);
  // A click that lands before the page's script has loaded does nothing, so it is tried again.
  await expect(async () => {
    await page.getByRole('button', { name: 'My Team', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2, name: 'My team' })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass();
  await page.getByRole('button', { name: /^MID 1: / }).click();
  await page.getByRole('button', { name: /^MID 2: / }).click();
  const unconfirmed = page.getByRole('region', { name: 'Unconfirmed changes' });
  await expect(unconfirmed).toBeVisible();
  const myTeam = page.url();
  const question = page.getByRole('alertdialog');
  const back = () => page.evaluate(() => window.history.back());

  await back();
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Keep editing' }).click();
  await expect(unconfirmed).toBeVisible();
  expect(page.url()).toBe(myTeam);

  await page
    .getByRole('banner')
    .getByRole('button', { name: /League$/ })
    .click();
  await page
    .getByRole('dialog', { name: 'Select league' })
    .getByRole('button', { name: /League$/ })
    .first()
    .click();
  await expect(question).toBeVisible();
  await question.getByRole('button', { name: 'Keep editing' }).click();
  expect(page.url()).toBe(myTeam);

  await back();
  await question.getByRole('button', { name: 'Leave without saving' }).click();
  await expect(page).toHaveURL(new RegExp(`/leagues/${leagueId}$`));
});
