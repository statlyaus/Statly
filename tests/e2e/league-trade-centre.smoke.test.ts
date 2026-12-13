import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  authenticateAsDevelopmentUser,
  collectRuntimeErrors,
  expectNoAppErrorBoundary,
  expectNoPageLevelHorizontalOverflow,
} from './helpers/devAuth';
import { E2E_LEAGUE_ID } from './global.setup';

const leagueId = process.env.STATLY_E2E_LEAGUE_ID ?? E2E_LEAGUE_ID;

const viewports = [
  { name: 'wide desktop', width: 1920, height: 1000, mobile: false },
  { name: 'desktop', width: 1440, height: 1000, mobile: false },
  { name: 'tablet', width: 1024, height: 900, mobile: false },
  { name: 'mobile', width: 390, height: 844, mobile: true },
  { name: 'compact mobile', width: 320, height: 800, mobile: true },
] as const;

test('trade centre remains usable and responsive across supported viewports', async ({ page }) => {
  const runtimeErrors = collectRuntimeErrors(page);
  await authenticateAsDevelopmentUser(page);
  await page.goto(`/leagues/${leagueId}?tab=trades`);
  await expect(page.getByRole('heading', { name: 'Trades', level: 2 })).toBeVisible();
  // Retry clicking Propose trade if the first click landed before React hydrated the trade panel.
  await expect(async () => {
    const proposeButton = page.getByRole('button', { name: 'Propose trade' });
    if (await proposeButton.isVisible()) {
      await proposeButton.click();
    }
    await expect(page.getByLabel('Trade with')).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });

  const sendRoster = rosterSection(page, 'Robbo Rockers sends');
  const receiveRoster = rosterSection(page, 'AFL Legends sends');
  const selectionTray = page.locator('[data-trade-selection-tray]');
  const composerContent = page.locator('[data-trade-composer-content]');

  await expect(page.getByLabel('Trade with')).toHaveValue('e2e-member-bot');

  for (const viewport of viewports) {
    await test.step(viewport.name, async () => {
      await page.setViewportSize(viewport);
      await composerContent.evaluate((element) => element.scrollTo({ top: 0 }));

      // One roster at a time at every width: "You give" and "You get" tabs.
      await assertRosterSwitch(page, sendRoster, receiveRoster);

      await assertMajorControlsAreTouchSized(page, viewport.mobile);
      await expectNoPageLevelHorizontalOverflow(page);
      await assertRosterTableIsBounded(page, 'Robbo Rockers');
      await assertPersistentSelectionTray(composerContent, selectionTray);
    });
  }

  await page.setViewportSize({ width: 1440, height: 1000 });
  await composerContent.evaluate((element) => element.scrollTo({ top: 0 }));
  await expect(sendRoster).toBeVisible();

  await sendRoster.getByRole('checkbox', { name: /Darcy Cameron/ }).check();
  // Only the open tab's roster is in the accessibility tree, so check each side while it shows.
  await expect(sendRoster.getByRole('row', { name: /Darcy Cameron/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await page
    .getByRole('group', { name: 'Choose roster' })
    .getByRole('button', { name: /You get from AFL Legends/i })
    .click();
  await receiveRoster.getByRole('checkbox', { name: /Zach Merrett/ }).check();
  await expect(receiveRoster.getByRole('row', { name: /Zach Merrett/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await expect(page.getByText('2 players selected')).toBeVisible();
  await expect(page.getByText('Ready')).toBeVisible();

  await page.getByRole('button', { name: 'Review trade' }).click();
  await expect(page.getByRole('heading', { name: 'Send to AFL Legends?' })).toBeFocused();

  const sendingPackage = page.getByRole('region', { name: 'You send package' });
  const receivingPackage = page.getByRole('region', { name: 'You receive package' });
  await expect(sendingPackage).toContainText('Darcy Cameron');
  await expect(receivingPackage).toContainText('Zach Merrett');
  await page.getByRole('button', { name: 'All categories' }).click();
  await expect(page.getByText(/per-game averages per player/i)).toBeVisible();

  for (const viewport of viewports.slice(1)) {
    await test.step(`${viewport.name} final checkpoint`, async () => {
      await page.setViewportSize(viewport);
      const checkpoint = page.getByRole('region', { name: 'Send to AFL Legends?' });
      await expect(checkpoint).toBeVisible();
      await expect(checkpoint.locator('dt')).toHaveText([
        'You send',
        'You receive',
        'Expires',
        'Deadline',
      ]);
      await expect(checkpoint).toContainText('Darcy Cameron');
      await expect(checkpoint).toContainText('Zach Merrett');
      await expect(checkpoint).toContainText('swap straight away');

      const back = checkpoint.getByRole('button', { name: 'Edit' });
      const submit = checkpoint.getByRole('button', { name: 'Send offer to AFL Legends' });
      for (const action of [back, submit]) {
        const box = await action.boundingBox();
        expect(box, 'checkpoint action should have a measurable box').not.toBeNull();
        expect(
          box!.height,
          'checkpoint actions should be at least 44px high'
        ).toBeGreaterThanOrEqual(44);
      }
      await expectNoPageLevelHorizontalOverflow(page);
    });
  }

  await page.getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('button', { name: 'Review trade' })).toBeFocused();
  await page
    .getByRole('group', { name: 'Choose roster' })
    .getByRole('button', { name: /You give from Robbo Rockers, 1 selected/i })
    .click();
  await expect(sendRoster.getByRole('row', { name: /Darcy Cameron/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );
  await page
    .getByRole('group', { name: 'Choose roster' })
    .getByRole('button', { name: /You get from AFL Legends, 1 selected/i })
    .click();
  await expect(receiveRoster.getByRole('row', { name: /Zach Merrett/ })).toHaveAttribute(
    'aria-selected',
    'true'
  );

  await expectNoAppErrorBoundary(page);
  expect(runtimeErrors).toEqual([]);
});

async function assertRosterSwitch(
  page: Page,
  sendRoster: Locator,
  receiveRoster: Locator
): Promise<void> {
  const rosterSwitch = page.getByRole('group', { name: 'Choose roster' });
  const sendButton = rosterSwitch.getByRole('button', {
    name: /You give from Robbo Rockers, \d+ selected/i,
  });
  const receiveButton = rosterSwitch.getByRole('button', {
    name: /You get from AFL Legends, \d+ selected/i,
  });

  await expect(rosterSwitch).toBeVisible();
  await sendButton.click();
  await expect(sendButton).toHaveAttribute('aria-pressed', 'true');
  await expect(receiveButton).toHaveAttribute('aria-pressed', 'false');
  await expect(sendRoster).toBeVisible();
  await expect(receiveRoster).toBeHidden();

  await receiveButton.click();
  await expect(sendButton).toHaveAttribute('aria-pressed', 'false');
  await expect(receiveButton).toHaveAttribute('aria-pressed', 'true');
  await expect(sendRoster).toBeHidden();
  await expect(receiveRoster).toBeVisible();

  await sendButton.click();
  await expect(sendButton).toHaveAttribute('aria-pressed', 'true');
  await expect(sendRoster).toBeVisible();
  await expect(receiveRoster).toBeHidden();
}

async function assertMajorControlsAreTouchSized(page: Page, mobile: boolean): Promise<void> {
  const controls = [
    page.getByLabel('Trade with'),
    page.getByRole('button', { name: 'Clear selected players' }),
    page.getByRole('button', { name: 'Review trade' }),
    page.getByRole('searchbox', { name: 'Search Robbo Rockers roster' }),
    page.getByRole('button', { name: /You give from Robbo Rockers, \d+ selected/i }),
    page.getByRole('button', { name: /You get from AFL Legends, \d+ selected/i }),
  ];
  // Touch targets on phones; compact desktop controls may be 36px.
  const minimum = mobile ? 44 : 36;

  for (const control of controls) {
    await expect(control).toBeVisible();
    const box = await control.boundingBox();
    expect(box, 'major control should have a measurable box').not.toBeNull();
    expect(
      box!.height,
      `major controls should be at least ${minimum}px high`
    ).toBeGreaterThanOrEqual(minimum);
  }
}

async function assertRosterTableIsBounded(page: Page, teamName: string): Promise<void> {
  const scrollRegion = page.getByLabel(`${teamName} roster table, horizontally scrollable`);
  await expect(scrollRegion).toBeVisible();

  const widths = await scrollRegion.evaluate((element) => ({
    client: element.clientWidth,
    scroll: element.scrollWidth,
    overflowX: getComputedStyle(element).overflowX,
  }));

  // The table either fits or scrolls inside its own region, never the page.
  expect(['auto', 'scroll']).toContain(widths.overflowX);
  expect(widths.scroll).toBeGreaterThanOrEqual(widths.client);
}

async function assertPersistentSelectionTray(
  composerContent: Locator,
  selectionTray: Locator
): Promise<void> {
  await selectionTray.scrollIntoViewIfNeeded();
  await expect(selectionTray).toBeInViewport();
  const initialBox = await selectionTray.boundingBox();
  expect(initialBox, 'selection tray should have a measurable box').not.toBeNull();

  const canScroll = await composerContent.evaluate(
    (element) => element.scrollHeight > element.clientHeight
  );
  if (canScroll) {
    await composerContent.evaluate((element) => element.scrollTo({ top: element.scrollHeight }));
    await expect
      .poll(() => composerContent.evaluate((element) => element.scrollTop))
      .toBeGreaterThan(0);
  }
  await expect(selectionTray).toBeInViewport();

  const scrolledBox = await selectionTray.boundingBox();
  expect(
    scrolledBox,
    'selection tray should remain measurable after inner scrolling'
  ).not.toBeNull();
  expect(Math.abs(scrolledBox!.y - initialBox!.y)).toBeLessThanOrEqual(1);
}

function rosterSection(page: Page, heading: string): Locator {
  return page
    .getByRole('heading', { name: heading, includeHidden: true })
    .locator('xpath=ancestor::section[1]');
}
