import { expect, test, type Page } from '@playwright/test';

/**
 * Keyboard focus on the public front page under forced colours (Windows high contrast). Forced
 * colours drop box-shadows, so a focus ring drawn as a shadow vanishes there. Every stop from the
 * skip link through the masthead, the tabs, the front page and the footer must show the style
 * guide's 3px dashed outline instead. The story collage keeps its own solid outline (the brand
 * audit's collage exception), so it only has to show some outline.
 */

type Stop = {
  name: string;
  outlineStyle: string;
  outlineWidth: string;
  inCollage: boolean;
  inFooter: boolean;
};

async function tabTo(page: Page): Promise<Stop> {
  await page.keyboard.press('Tab');
  return page.evaluate(() => {
    const element = document.activeElement as HTMLElement;
    const style = getComputedStyle(element);
    return {
      name: `${element.tagName.toLowerCase()} "${(element.getAttribute('aria-label') ?? element.textContent ?? '').trim().slice(0, 40)}"`,
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      inCollage: element.closest('[data-collage]') !== null,
      inFooter: element.closest('footer') !== null,
    };
  });
}

for (const viewport of [
  { width: 1280, height: 900 },
  { width: 390, height: 844 },
]) {
  test.describe(`public focus under forced colours at ${viewport.width}px`, () => {
    test.use({ viewport, forcedColors: 'active' });

    test('every stop on the front page shows an outline', async ({ page }) => {
      test.setTimeout(120_000);
      await page.goto('/');
      expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);

      const first = await tabTo(page);
      expect(first.name).toBe('a "Skip to content"');

      const stops = [first];
      // Tab until the last footer link, then one more lands back outside it.
      while (stops.length < 300) {
        const stop = await tabTo(page);
        if (stops.at(-1)?.inFooter && !stop.inFooter) break;
        stops.push(stop);
      }

      const names = stops.map((stop) => stop.name);
      expect(names).toContain('a "Statly home"');
      expect(names).toContain('a "Trades"');
      // The trade front page rendered, not the plain fallback.
      expect(names).toContain('a "Every trade, biggest result first"');
      expect(names).toContain('a "Privacy Policy"');

      const missing = stops
        .filter((stop) =>
          stop.inCollage
            ? stop.outlineStyle === 'none'
            : stop.outlineStyle !== 'dashed' || stop.outlineWidth !== '3px'
        )
        .map((stop) => `${stop.name}: ${stop.outlineStyle} ${stop.outlineWidth}`);
      expect(missing).toEqual([]);
    });
  });
}
