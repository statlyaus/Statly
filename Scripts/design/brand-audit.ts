// Brand audit of any page or mockup, outside the test suite: the same element-by-element rules as
// tests/e2e/helpers/brandAudit.ts (docs/product/style-guide.md), at one or more widths.
// Usage: npm run brand:audit -- <url | html file> [--widths 1280,390] [--exclude <selector>]...
// Exit 0 when nothing is found, 1 on findings, 2 on bad input or a page that will not load.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium } from '@playwright/test';

import { audit, type Findings } from '../../tests/e2e/helpers/brandAudit';

function parseArgs(argv: string[]) {
  let target = '';
  let widths = [1280, 390];
  const exclusions: string[] = [];
  let bad = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--widths') widths = (argv[++i] ?? '').split(',').map(Number);
    else if (arg === '--exclude') exclusions.push(argv[++i] ?? '');
    else if (!target && !arg.startsWith('-')) target = arg;
    else bad = true;
  }
  if (bad || !target || widths.some((w) => !Number.isInteger(w) || w < 200)) {
    console.error(
      'Usage: npm run brand:audit -- <url | html file> [--widths 1280,390] [--exclude <selector>]...'
    );
    process.exit(2);
  }
  const url = /^https?:\/\//.test(target) ? target : pathToFileURL(resolve(target)).href;
  return { url, widths, exclusions };
}

async function main() {
  const { url, widths, exclusions } = parseArgs(process.argv.slice(2));
  const browser = await chromium.launch();
  let total = 0;
  try {
    for (const width of widths) {
      const page = await browser.newPage({
        viewport: { width, height: 900 },
        reducedMotion: 'reduce',
      });
      // tsx keeps function names with a __name helper that does not exist in the page.
      await page.addInitScript('globalThis.__name = (f) => f;');
      const response = await page.goto(url, { waitUntil: 'networkidle' });
      if (response && !response.ok()) {
        console.error(`${url} answered ${response.status()}.`);
        process.exit(2);
      }
      // Without a `main` only the header and footer would be read, and the page would look clean.
      if ((await page.locator('main').count()) === 0) {
        console.error(`${url} has no <main> element: nothing to audit. Wrap the mockup in <main>.`);
        process.exit(2);
      }
      await page.evaluate(() => document.fonts.ready);
      const { findings, skipped } = await page.evaluate(audit, exclusions);
      const rules = (Object.keys(findings) as (keyof Findings)[]).filter((r) => findings[r].length);
      const count = rules.reduce((n, r) => n + findings[r].length, 0);
      total += count;
      console.log(`${width}px: ${count === 0 ? 'no findings' : `${count} finding(s)`}`);
      for (const rule of rules) {
        console.log(`  ${rule} (${findings[rule].length})`);
        for (const finding of findings[rule].slice(0, 10)) console.log(`    ${finding}`);
        if (findings[rule].length > 10) console.log(`    and ${findings[rule].length - 10} more`);
      }
      exclusions.forEach((selector, i) =>
        console.log(`  skipped ${skipped[i]} inside ${selector}`)
      );
      await page.close();
    }
  } finally {
    await browser.close();
  }
  process.exit(total === 0 ? 0 : 1);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
});
