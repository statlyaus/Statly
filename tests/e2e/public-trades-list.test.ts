import { expect, test } from '@playwright/test';

/**
 * The public trade list (/afl/trades): filters in a rail, one row per trade, and the chosen trade open
 * in a preview beside the list. Everything lives in the address, so it works without scripts.
 */

const rows = 'section[aria-labelledby="results-heading"] li > a';
const preview = '#trade-preview';

test.describe('trade list with a preview at 1280px', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('opens the first trade, then the one clicked, and keeps it in the address', async ({
    page,
  }) => {
    await page.goto('/afl/trades?year=all');
    await expect(page.locator(preview).getByText('Where the trade went')).toBeVisible();
    await expect(page.locator(rows).first()).toHaveAttribute('aria-current', 'true');

    const count = await page.locator(rows).count();
    expect(count, 'the sample bundle lists more than one trade').toBeGreaterThan(1);
    const second = page.locator(rows).nth(1);
    const href = await second.getAttribute('href');
    expect(href).toContain('trade=');
    await second.click();
    await expect(page).toHaveURL(/trade=/u);
    await expect(page.locator(rows).nth(1)).toHaveAttribute('aria-current', 'true');
    await expect(page.locator(rows).first()).not.toHaveAttribute('aria-current', 'true');
    await expect(
      page.locator(preview).getByRole('link', { name: 'Open the full trade' })
    ).toBeVisible();
    // The page keeps its title, so a polite line says which trade is now open.
    await expect(page.locator('.afl-trade-story > p[aria-live="polite"]')).toContainText('Showing');
  });

  test('reads the heading before the rail but keeps the rail on the left', async ({ page }) => {
    await page.goto('/afl/trades?year=all');
    const rail = page.getByRole('navigation', { name: 'Filter the trades' });
    const heading = page.getByRole('heading', { level: 1 });
    const headingFirst = await heading.evaluate(
      (h1, nav) => Boolean(h1.compareDocumentPosition(nav!) & Node.DOCUMENT_POSITION_FOLLOWING),
      await rail.elementHandle()
    );
    expect(headingFirst, 'the h1 comes before the rail in reading order').toBe(true);
    const [railBox, headingBox, previewBox] = await Promise.all([
      rail.boundingBox(),
      heading.boundingBox(),
      page.locator(preview).boundingBox(),
    ]);
    expect(railBox!.x).toBeLessThan(headingBox!.x);
    expect(headingBox!.x).toBeLessThan(previewBox!.x);
    expect(railBox!.y).toBeLessThan(headingBox!.y + headingBox!.height);
  });

  test('narrows the list to a club from the rail', async ({ page }) => {
    await page.goto('/afl/trades?year=all');
    const rail = page.getByRole('navigation', { name: 'Filter the trades' });
    const club = rail.locator('a[href*="club="]').first();
    const name = (await club.locator('span.truncate').textContent())?.trim() ?? '';
    await club.click();
    await expect(page).toHaveURL(/club=/u);
    await expect(page.locator('#results-heading')).toContainText(name);
    await expect(rail.getByRole('link', { name: 'Clear' })).toBeVisible();
  });

  test('changes the list before the server answers, sends the trades once, and goes back', async ({
    page,
  }) => {
    await page.goto('/afl/trades?year=all');
    const rail = page.getByRole('navigation', { name: 'Filter the trades' });
    const heading = page.locator('#results-heading');
    const everyYear = (await heading.textContent())!;
    const firstTrade = await page.locator('#trade-preview-title').textContent();

    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    let sent = '';
    await page.route(/\/afl\/trades\?.*_rsc=/u, async (route) => {
      await held;
      const response = await route.fetch();
      sent = await response.text();
      await route.fulfill({ response });
    });
    const yearLinks = rail.getByRole('link', { name: /^20\d\d/u });
    const year = (await yearLinks.last().locator('.rail-label').textContent())!.trim();
    const oldest = rail.getByRole('link', { name: new RegExp(`^${year}`, 'u') });
    await oldest.click();
    await expect(heading).toContainText(year);
    await expect(oldest).toHaveAttribute('aria-current', 'true');
    await expect(page.locator(rows).first()).toHaveAttribute('aria-current', 'true');
    await expect(page.locator('#trade-preview-title')).toHaveText(firstTrade!);
    await expect(page).toHaveURL(/year=all/u);

    answer();
    await expect(page).toHaveURL(new RegExp(`year=${year}`, 'u'));
    await expect(page.locator('#trade-preview-title')).not.toHaveText(firstTrade!);
    expect(sent, 'the filter’s answer leaves out the list the browser has').not.toContain(
      'clubNames'
    );

    await page.goBack();
    await expect(heading).toHaveText(everyYear);
    await expect(page.locator('#trade-preview-title')).toHaveText(firstTrade!);
  });

  test('searches as it is typed, and a reload keeps the search', async ({ page }) => {
    await page.goto('/afl/trades');
    const box = page.getByRole('searchbox', { name: /Search trades/u });
    await box.fill('geelong');
    await expect(page).toHaveURL(/year=all&q=geelong/u);
    const found = await page.locator(rows).count();
    expect(found).toBeGreaterThan(0);
    await page.reload();
    await expect(box).toHaveValue('geelong');
    await expect(page.locator(rows)).toHaveCount(found);
  });
});

test.describe('trade list rows on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('shows everything each club got, wrapping instead of cutting it off', async ({ page }) => {
    await page.goto('/afl/trades?year=all');
    const got = page.locator(`${rows} > span:last-child`);
    expect(await got.count(), 'the sample bundle lists trades').toBeGreaterThan(0);
    const cut = await got.evaluateAll((spans) =>
      spans
        .filter((span) => span.scrollWidth > span.clientWidth)
        .map((span) => span.textContent?.trim() ?? '')
    );
    expect(cut, 'rows whose "got" line is cut off').toEqual([]);
  });
});

test.describe('trade list on a short laptop screen', () => {
  test.use({ viewport: { width: 1280, height: 400 } });

  test('ends the page at the footer while the list scrolls in its column', async ({ page }) => {
    await page.goto('/afl/trades?year=all');
    const list = page.locator('section[aria-labelledby="results-heading"]');
    expect(
      await list.evaluate((el) => el.scrollHeight > el.clientHeight),
      'the list is taller than its column'
    ).toBe(true);

    // Hidden labels in the rows (sr-only, absolutely positioned) once escaped the column and
    // stretched the page into a blank tail below the footer.
    const { pageHeight, footerBottom } = await page.evaluate(() => ({
      pageHeight: document.documentElement.scrollHeight,
      footerBottom: Math.ceil(
        (document.querySelector('footer')?.getBoundingClientRect().bottom ?? 0) + window.scrollY
      ),
    }));
    expect(pageHeight).toBeLessThanOrEqual(footerBottom);
  });
});

test.describe('trade list on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('shows the list, then the chosen trade alone with a way back', async ({ page }) => {
    await page.goto('/afl/trades?year=all');
    await expect(page.locator(preview)).toBeHidden();
    await page.locator(rows).first().click();
    await expect(page).toHaveURL(/trade=/u);
    await expect(page.locator(preview)).toBeVisible();
    await expect(page.locator(rows).first()).toBeHidden();
    // The list's h1 went with the list: the trade keeps one, and focus moves to the trade.
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('#trade-preview-title')).toBeFocused();
    await page.getByRole('link', { name: '← All trades' }).click();
    await expect(page).not.toHaveURL(/trade=/u);
    await expect(page.locator(rows).first()).toBeVisible();
  });

  test('leaves focus alone when the page loads with a trade already open', async ({ page }) => {
    await page.goto('/afl/trades?year=all');
    const href = await page.locator(rows).first().getAttribute('href');
    await page.goto(href!);
    await expect(page.locator(preview)).toBeVisible();
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    await expect(page.locator('#trade-preview-title')).not.toBeFocused();
  });
});

test.describe('trade list filters on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('applies a year as soon as it is chosen, with no button to press', async ({ page }) => {
    await page.goto('/afl/trades?year=all');
    const filters = page.getByRole('form', { name: 'Filter the trades' });
    await expect(filters.getByRole('button', { name: 'Show trades' })).toHaveCount(0);
    const year = filters.getByRole('combobox', { name: 'Year' });
    const choice = await year.locator('option').nth(1).getAttribute('value');
    expect(choice, 'the sample bundle has a trade year').toMatch(/^\d{4}$/u);
    await year.focus();
    await year.selectOption(choice!);
    await expect(page).toHaveURL(new RegExp(`year=${choice}`, 'u'));
    await expect(page.locator('.afl-trade-story > p[aria-live="polite"]')).toContainText(
      `from ${choice}`
    );
    await expect(year).toBeFocused();
  });
});

test.describe('trade list filters on a phone with JavaScript off', () => {
  test.use({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });

  test('keeps the button that applies the filters', async ({ page }) => {
    await page.goto('/afl/trades?year=all');
    const filters = page.getByRole('form', { name: 'Filter the trades' });
    const year = filters.getByRole('combobox', { name: 'Year' });
    const choice = await year.locator('option').nth(1).getAttribute('value');
    await year.selectOption(choice!);
    await filters.getByRole('button', { name: 'Show trades' }).click();
    await expect(page).toHaveURL(new RegExp(`year=${choice}`, 'u'));
    await expect(page.locator('.afl-trade-story > p[aria-live="polite"]')).toContainText(
      `from ${choice}`
    );
  });
});
