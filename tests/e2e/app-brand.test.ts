import { expect, test, type Page } from '@playwright/test';

import { auditPage, EMPTY } from './helpers/brandAudit';
import { axeViolations } from './helpers/axe';
import { authenticateAsDevelopmentUser } from './helpers/devAuth';
import { removeFinishedRound, seedFinishedRound } from './helpers/matchupScenarioFixture';
import { seedWaiverScenario, WAIVER_SCENARIO } from './helpers/waiverScenarioFixture';
import { E2E_DRAFT_ID, E2E_LEAGUE_ID, E2E_PLAYER_ID } from './global.setup';

/**
 * Brand conformance of the signed-in fantasy app (docs/product/style-guide.md), with the same
 * element-by-element audit as the public trade pages (`helpers/brandAudit.ts`).
 *
 * Nothing is skipped: the league (08), social (09), trade centre (10a) and draft room (10b) palettes
 * are gone.
 */
const PAGES: ReadonlyArray<{
  path: string;
  ready: (page: Page) => Promise<void>;
}> = [
  { path: '/dashboard', ready: heading(1) },
  { path: `/leagues/${E2E_LEAGUE_ID}`, ready: heading(1) },
  {
    path: `/leagues/${E2E_LEAGUE_ID}?tab=roster`,
    ready: heading(3, 'On the field'),
  },
  // The seeded round 1 result: the ladder and the category table must be on screen.
  { path: `/leagues/${E2E_LEAGUE_ID}?tab=standings`, ready: text('AFL Legends') },
  {
    path: `/leagues/${E2E_LEAGUE_ID}?tab=matchups`,
    ready: async (page) => {
      await expect(
        page.getByRole('table', { name: /totals by scoring category|^Categories$/i })
      ).toBeVisible({
        timeout: 30_000,
      });
    },
  },
  {
    path: `/leagues/${WAIVER_SCENARIO.leagueId}?tab=waivers`,
    ready: text(WAIVER_SCENARIO.freeAgentName),
  },
  { path: '/players', ready: heading(1) },
  // Public, but on the fantasy site and in the same brand.
  { path: '/move-your-league', ready: heading(1) },
  { path: `/players/${E2E_PLAYER_ID}`, ready: heading(1) },
  // League social (ticket 09): chat, the message board and activity.
  { path: `/leagues/${E2E_LEAGUE_ID}/social`, ready: heading(1) },
  { path: `/leagues/${E2E_LEAGUE_ID}/social?view=board`, ready: heading(2, 'Message board') },
  { path: `/leagues/${E2E_LEAGUE_ID}/social?view=activity`, ready: heading(2) },
  // Trade centre (ticket 10a): the offers list.
  { path: `/leagues/${E2E_LEAGUE_ID}?tab=trades`, ready: heading(2, 'Trades') },
  // Draft room (ticket 10b): the seeded draft, live or complete.
  {
    path: `/drafts/${E2E_DRAFT_ID}`,
    ready: async (page) => {
      await expect(page.locator('body')).toContainText(
        /Pick \d+ of \d+|Draft is complete|Draft room is ready/,
        { timeout: 30_000 }
      );
    },
  },
];

function text(words: string) {
  return async (page: Page) => {
    // A phone and a wide screen lay a list out differently, and the page carries both.
    await expect(
      page.locator('main').getByText(words).filter({ visible: true }).first()
    ).toBeVisible({ timeout: 30_000 });
  };
}

function heading(level: number, name?: string) {
  return async (page: Page) => {
    await expect(page.getByRole('heading', { level, name }).first()).toBeVisible({
      timeout: 30_000,
    });
  };
}

test.beforeAll(async () => {
  await seedFinishedRound();
  await seedWaiverScenario();
});

test.afterAll(async () => {
  await removeFinishedRound();
});

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`the fantasy app follows the brand at ${viewport.width}px`, () => {
    test.use({ viewport });

    test('dashboard, league, My Team, standings, matchups, waivers, players, social, trades and the draft room', async ({
      page,
    }) => {
      test.setTimeout(480_000);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await authenticateAsDevelopmentUser(page);

      for (const { path, ready } of PAGES) {
        await test.step(path, async () => {
          await page.goto(path);
          await ready(page);
          const { findings } = await auditPage(page);
          expect.soft(findings, path).toEqual(EMPTY);
          expect.soft(await axeViolations(page), `${path} (axe)`).toEqual([]);
        });
      }
    });
  });
}

// Every link, search and the league switcher share the bar from 1280px (`xl`), and at 1536px (`2xl`)
// search, the league and the account name all widen, so none of the links may be cut off at either.
for (const width of [1280, 1536]) {
  test(`the signed-in header shows every link in full at ${width}px`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: 900 });
    await authenticateAsDevelopmentUser(page);
    await page.goto('/dashboard');
    await heading(1)(page);
    const banner = page.getByRole('banner');
    // The longest label the switcher can show: it is cut at its own cap, never at the links' cost.
    const label = banner.locator('[aria-haspopup="dialog"] > span').first();
    await expect(label).toBeVisible({ timeout: 30_000 });
    await label.evaluate((element) => {
      element.textContent = 'The Very Long Premiership League Name';
    });
    await banner.locator('[aria-label^="Account menu"] > span.truncate').evaluate((element) => {
      element.textContent = 'A Manager With A Very Long Name';
    });
    const nav = await banner.getByRole('navigation', { name: 'Main' }).boundingBox();
    for (const item of await banner
      .getByRole('navigation', { name: 'Main' })
      .locator('a, button')
      .all()) {
      const box = await item.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(nav!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(nav!.x + nav!.width);
    }
  });
}

test('the wide desktop header, with the league switcher, follows the brand', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1536, height: 900 });
  await authenticateAsDevelopmentUser(page);
  await page.goto('/dashboard');
  await heading(1)(page);
  // The switcher sits on the clean white app header with ink text.
  const switcher = page.getByRole('banner').locator('[aria-haspopup="dialog"]').first();
  await expect(switcher).toBeVisible({ timeout: 30_000 });
  await expect(switcher).toHaveCSS('color', 'rgb(17, 17, 17)');
  await expect(switcher).toHaveClass(/rounded-cut/);
  const { findings } = await auditPage(page);
  expect.soft(findings, '/dashboard at 1536px').toEqual(EMPTY);
});

test('the sign-in page follows the brand', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const viewport of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    for (const path of ['/login', '/login?next=%2Ftipping%2Fhub']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({
        timeout: 30_000,
      });
      const { findings } = await auditPage(page);
      expect.soft(findings, `${path} at ${viewport.width}px`).toEqual(EMPTY);
    }
  }
});

// The chat launcher and the panel it opens float over every league page.
test('the league chat launcher and panel follow the brand', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await authenticateAsDevelopmentUser(page);
  await page.goto(`/leagues/${E2E_LEAGUE_ID}`);
  await heading(1)(page);
  await page.getByRole('button', { name: /open league chat/i }).click();
  await expect(page.getByLabel('League chat', { exact: true })).toBeVisible({ timeout: 30_000 });
  const { findings } = await auditPage(page);
  expect.soft(findings, 'league chat panel').toEqual(EMPTY);
});

// The trade composer: both rosters, the selection tray and the sticky summary.
test('the trade composer follows the brand', async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1280, height: 900 });
  await authenticateAsDevelopmentUser(page);
  await page.goto(`/leagues/${E2E_LEAGUE_ID}?tab=trades`);
  await heading(2, 'Trades')(page);
  // Retry clicking Propose trade if the first click landed before React hydrated the trade panel.
  await expect(async () => {
    const proposeButton = page.getByRole('button', { name: 'Propose trade' });
    if (await proposeButton.isVisible()) {
      await proposeButton.click();
    }
    await expect(page.getByLabel('Trade with')).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
  const { findings } = await auditPage(page);
  expect.soft(findings, 'trade composer').toEqual(EMPTY);
});
