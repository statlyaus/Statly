import { expect, test } from '@playwright/test';

import {
  authenticateAsDevelopmentUser,
  collectRuntimeErrors,
  expectNoAppErrorBoundary,
  expectNoPageLevelHorizontalOverflow,
} from './helpers/devAuth';

test('a commissioner pastes a ladder and a signed-out mate picks their team from the invite', async ({
  browser,
  page,
}) => {
  const runtimeErrors = collectRuntimeErrors(page);
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await authenticateAsDevelopmentUser(page);

  await page.goto('/leagues/new');
  await page.getByLabel('League name').fill('E2E Moved League');
  await page.getByText("Moving a league? Add your mates' teams").click();
  await page
    .getByLabel("Paste teams or last season's ladder")
    .fill('1 Bayside Ballers - Lachie\n2 Bontempelli FC - Bazza\n3 Spoon Collectors - Tommo');
  await page.getByRole('button', { name: 'Import teams' }).click();
  await expect(page.getByText('3 teams, 2 for your mates to claim')).toBeVisible();
  await page.getByRole('button', { name: 'Create league' }).click();
  await expect(page).toHaveURL(/\/leagues\/(?!new)[^/]+$/);

  await page.getByRole('button', { name: 'Copy group chat message' }).click();
  await expect(page.getByRole('button', { name: 'Message copied' })).toBeVisible();
  const message = await page.evaluate(() => navigator.clipboard.readText());
  expect(message).toContain('2 teams are waiting to be claimed.');
  const inviteUrl = new URL(/https?:\/\/\S+/.exec(message)![0]);

  const mate = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const matePage = await mate.newPage();
  await matePage.goto(new URL(inviteUrl.pathname + inviteUrl.search, page.url()).toString());
  await expect(matePage.getByRole('heading', { name: 'E2E Moved League' })).toBeVisible();
  await matePage.getByRole('button', { name: 'Claim Bontempelli FC' }).click();
  await expect(
    matePage.getByText('Sign in or create an account to claim Bontempelli FC.')
  ).toBeVisible();
  await expect(matePage.getByRole('link', { name: 'Create account' })).toHaveAttribute(
    'href',
    /team%3DBontempelli/
  );
  await expectNoPageLevelHorizontalOverflow(matePage);
  await mate.close();

  await expectNoAppErrorBoundary(page);
  expect(runtimeErrors).toEqual([]);
});
