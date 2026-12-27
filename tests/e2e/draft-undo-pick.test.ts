import { expect, test } from '@playwright/test';

import { authenticateAsDevelopmentUser, expectNoAppErrorBoundary } from './helpers/devAuth';
import { seedDraftLifecycleFixture } from './helpers/draftLifecycleFixture';

test('a commissioner undoes the last pick, and the player can be drafted again', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  const fixture = await seedDraftLifecycleFixture();
  await authenticateAsDevelopmentUser(page);
  await page.goto(`/drafts/${fixture.draftId}`);
  await expect(page.locator('body')).toContainText('Pick 1 of 4');

  const select = page.getByRole('button', { name: /^Select / }).first();
  await expect(select).toBeEnabled();
  const player = (await select.getAttribute('aria-label'))!.replace(/^Select /, '');
  await select.click();
  await page.getByRole('button', { name: /^Confirm pick: / }).click();
  await expect(page.locator('body')).toContainText('Pick 2 of 4');
  const selectAgain = page.getByRole('button', { name: `Select ${player}`, exact: true });
  await expect(selectAgain).toHaveCount(0);

  // Another open room has to follow without a reload.
  const other = await context.newPage();
  await authenticateAsDevelopmentUser(other);
  await other.goto(`/drafts/${fixture.draftId}`);
  await expect(other.locator('body')).toContainText('Pick 2 of 4');
  await expect(other.getByRole('button', { name: /^Select / }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Pause draft' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Pause draft' }).click();
  await page.getByRole('button', { name: 'Undo pick 1' }).click();
  const question = page.getByRole('alertdialog', { name: 'Undo pick 1?' });
  await expect(question).toContainText(player);
  await question.getByRole('button', { name: 'Undo pick' }).click();

  for (const room of [page, other]) {
    await expect(room.locator('body')).toContainText('Pick 1 of 4', { timeout: 20_000 });
    await expect(room.getByRole('button', { name: `Select ${player}`, exact: true })).toBeVisible({
      timeout: 20_000,
    });
  }
  await expect(page.getByRole('button', { name: /^Undo pick/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Resume draft' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Resume draft' }).click();
  await expect(selectAgain).toBeEnabled({ timeout: 20_000 });
  await selectAgain.click();
  await page.getByRole('button', { name: /^Confirm pick: / }).click();
  await expect(page.locator('body')).toContainText('Pick 2 of 4');
  await expectNoAppErrorBoundary(page);
});
