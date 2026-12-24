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
      await page.goto('/afl');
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
      expect(names).toContain('a "AFL Trades"');
      // The trade front page rendered, not the plain fallback.
      expect(names).toContain('a "Every trade"');
      expect(names).toContain('a "Privacy policy"');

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

// Outside forced colours the masthead stops open over the cobalt bar, so their outline needs 3:1
// against it (WCAG 1.4.11). The skip link sits outside the bar's ground, where the root focus colour
// is cobalt itself.
test('masthead focus outlines stand out from the cobalt bar', async ({ page }) => {
  await page.goto('/');
  const stops: { name: string; outline: string; bar: string; ratio: number }[] = [];
  for (let index = 0; index < 5; index += 1) {
    await page.keyboard.press('Tab');
    stops.push(
      await page.evaluate(() => {
        const luminance = (colour: string) => {
          const [r, g, b] = (colour.match(/[\d.]+/g) ?? []).slice(0, 3).map((part) => {
            const channel = Number(part) / 255;
            return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r + 0.7152 * g + 0.0722 * b;
        };
        const element = document.activeElement as HTMLElement;
        const outline = getComputedStyle(element).outlineColor;
        const bar = getComputedStyle(document.querySelector('header')!).backgroundColor;
        const [light, dark] = [luminance(outline), luminance(bar)].sort((a, b) => b - a);
        return {
          name: (element.getAttribute('aria-label') ?? element.textContent ?? '').trim(),
          outline,
          bar,
          ratio: Math.round(((light + 0.05) / (dark + 0.05)) * 10) / 10,
        };
      })
    );
  }

  expect(stops.map((stop) => stop.name)).toEqual([
    // No bar logo here: it waits until the masthead's wordmark has scrolled away.
    'Skip to content',
    'Home',
    'AFL Trades',
    'Fantasy',
    'Tipping',
  ]);
  const weak = stops
    .filter((stop) => stop.outline === stop.bar || stop.ratio < 3)
    .map((stop) => `${stop.name}: ${stop.outline} on ${stop.bar} (${stop.ratio}:1)`);
  expect(weak).toEqual([]);
});
