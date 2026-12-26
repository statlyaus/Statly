import { describe, expect, it } from 'vitest';

import { clubStyle } from '@/components/aflTradeStory/tradePageModel';
import { FALLBACK_GUERNSEY } from '@/lib/clubGuernseys';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  contrastRatio,
  readRootTokens,
  readTokenBlock,
  resolveColour,
} from '../../Scripts/design/contrast.mjs';

// Every colour pair the style guide names must hold in the values the app ships
// (docs/product/style-guide.md, "Colour roles"). Text needs 4.5:1; focus rings and control edges
// need 3:1 against their surface (WCAG 1.4.11). Add a pair here when a token gains a job.
const tokens = readRootTokens();
const ratio = (foreground: string, background: string) =>
  contrastRatio(resolveColour(tokens, foreground), resolveColour(tokens, background));

describe('design token contrast', () => {
  it.each([
    ['body text', '--foreground', '--background', 4.5],
    ['card text', '--card-foreground', '--card', 4.5],
    ['menu and dialog text', '--popover-foreground', '--popover', 4.5],
    ['secondary text', '--muted-foreground', '--background', 4.5],
    ['secondary text on a quiet panel', '--muted-foreground', '--muted', 4.5],
    ['primary action label', '--primary-foreground', '--primary', 4.5],
    ['secondary action label', '--secondary-foreground', '--secondary', 4.5],
    ['accent label', '--accent-foreground', '--accent', 4.5],
    ['brand bar label', '--brand-bar-foreground', '--brand-bar', 4.5],
    ['warning label', '--warning-foreground', '--warning', 4.5],
    ['amber words on the page', '--warning-text', '--background', 4.5],
    ['win label', '--result-win-foreground', '--result-win', 4.5],
    ['loss label', '--result-loss-foreground', '--result-loss', 4.5],
    ['draw label', '--result-draw-foreground', '--result-draw', 4.5],
    ['live label', '--status-live-foreground', '--status-live', 4.5],
    ['destructive text on the page', '--destructive-text', '--background', 4.5],
    ['destructive action label', '--destructive-foreground', '--destructive', 4.5],
    ['success text on the page', '--success', '--background', 4.5],
    ['link text on a tint panel', '--primary', '--secondary', 4.5],
    ['field text', '--field-foreground', '--field', 4.5],
    ['field placeholder', '--field-placeholder', '--field', 4.5],
    ['focus ring', '--ring', '--background', 3],
    ['primary action against the page', '--primary', '--background', 3],
    ['field edge on the page', '--input', '--background', 3],
    ['field edge on the field', '--input', '--field', 3],
    ['floating edge on the page', '--foreground', '--background', 3],
    ['menu row on the highlighter', '--popover-foreground', '--warning', 4.5],
    ['secondary text on the highlighter', '--muted-foreground', '--warning', 4.5],
  ])('%s holds %s on %s', (_role, foreground, background, minimum) => {
    expect(ratio(foreground, background)).toBeGreaterThanOrEqual(minimum);
  });
});

// Stone is the quiet ground (`--muted`, ticket 03c): status words and the area tokens that sit on it
// must hold there too, small labels (11–12px) at 5.5:1.
describe('words on stone and tint', () => {
  const STONE = '--muted';
  it.each([
    ['success words', '--success', 5.5],
    ['red words', '--destructive-text', 5.5],
    ['amber words', '--warning-text', 5.5],
    ['secondary text', '--muted-foreground', 5.5],
    ['live words', '--status-live', 5.5],
  ])('%s hold on stone and tint', (_role, foreground, minimum) => {
    expect(ratio(foreground, STONE)).toBeGreaterThanOrEqual(minimum);
    expect(ratio(foreground, '--brand-tint')).toBeGreaterThanOrEqual(minimum);
  });

  it('keeps red words readable on a 10% red chip over stone', () => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const hex = (name: string) => resolveColour(tokens, name);
      const channel = (colour: string) => Number.parseInt(colour.slice(i, i + 2), 16);
      return Math.round(channel(hex('--destructive')) * 0.1 + channel(hex('--brand-stone')) * 0.9);
    });
    const chip = `#${[r, g, b].map((value) => value!.toString(16).padStart(2, '0')).join('')}`;
    expect(contrastRatio(resolveColour(tokens, '--destructive-text'), chip)).toBeGreaterThanOrEqual(
      4.5
    );
  });

  it('keeps hairline dividers visible on the stone page', () => {
    expect(ratio('--border', STONE)).toBeGreaterThan(1.3);
  });
});

// The light grounds from the style guide ("Colour"). Ticket 03a adds them as tokens; until then the
// club squares are checked against the approved values.
const LIGHT_GROUNDS = { white: '#ffffff', stone: '#e8e6e1', tint: '#d9ddff' } as const;

const CLUBS = [
  'Adelaide',
  'Brisbane',
  'Carlton',
  'Collingwood',
  'Essendon',
  'Fremantle',
  'Geelong',
  'Gold Coast',
  'GWS',
  'Hawthorn',
  'Melbourne',
  'North Melbourne',
  'Port Adelaide',
  'Richmond',
  'St Kilda',
  'Sydney',
  'West Coast',
  'Western Bulldogs',
];

describe('club squares', () => {
  // A club square is a graphic, so it needs 3:1 against the ground it sits on (WCAG 1.4.11).
  it.each(CLUBS)('%s square stands out on every light ground', (club) => {
    const { fill } = clubStyle(club);
    expect(fill).not.toBe(FALLBACK_GUERNSEY.base);
    for (const [ground, hex] of Object.entries(LIGHT_GROUNDS)) {
      expect({ ground, ratio: contrastRatio(fill, hex) >= 3 }).toEqual({ ground, ratio: true });
    }
  });
});

// Each ground redefines the roles a component reads (style guide, "Grounds"); every pair must hold
// on every ground.
const css = readFileSync(join(process.cwd(), 'src/index.css'), 'utf8');
const GROUNDS = ['white', 'stone', 'tint', 'cobalt', 'ink', 'sun', 'red'] as const;

// Every top-level rule whose selector list names the ground, in source order.
function groundTokens(ground: string): Map<string, string> {
  const merged = new Map(tokens);
  for (const match of css.matchAll(/^([.\w\s,-]+)\{([^}]*)\}/gm)) {
    const selectors = match[1].split(',').map((selector) => selector.trim());
    if (!selectors.includes(`.ground-${ground}`)) continue;
    for (const [, name, value] of match[2].matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
      merged.set(name, value.trim());
    }
  }
  return merged;
}

describe.each(GROUNDS)('the %s ground', (ground) => {
  const tokensOnGround = groundTokens(ground);
  const onGround = (foreground: string, background: string) =>
    contrastRatio(
      resolveColour(tokensOnGround, foreground),
      resolveColour(tokensOnGround, background)
    );

  it.each([
    ['text', '--foreground', '--background', 4.5],
    ['secondary text', '--muted-foreground', '--background', 4.5],
    ['primary as text or mark', '--primary', '--background', 4.5],
    ['primary action label', '--primary-foreground', '--primary', 4.5],
    ['focus ring', '--ring', '--background', 3],
    ['win letter on the win chip', '--result-win-foreground', '--result-win', 4.5],
    ['win chip against the ground', '--result-win', '--background', 3],
    ['loss letter on the loss chip', '--result-loss-foreground', '--result-loss', 4.5],
    ['draw letter on the draw chip', '--result-draw-foreground', '--result-draw', 4.5],
  ])('%s holds', (_role, foreground, background, minimum) => {
    expect(onGround(foreground, background)).toBeGreaterThanOrEqual(minimum);
  });

  // No draw-chip-against-the-ground pair: stone on white is 1.26:1 by design and the D letter carries it.
  // The loss chip is white with a 2px ink edge: one of the two must stand out from the ground.
  it('loss chip stands out by its fill or its edge', () => {
    const outline = Math.max(
      onGround('--result-loss', '--background'),
      onGround('--result-loss-foreground', '--background')
    );
    expect(outline).toBeGreaterThanOrEqual(3);
  });
});

// Product colours (style guide, "Product colours", owner 2026-12-21): AFL Trades keeps the :root
// values, Fantasy and Tipping redefine them. The main action's words, the focus ring on every light
// ground, and Fantasy's danger action, which must never match its red main action.
const PRODUCTS = {
  trades: tokens,
  fantasy: new Map([...tokens, ...readTokenBlock(css, ":root:has([data-product='fantasy'])")]),
  tipping: new Map([...tokens, ...readTokenBlock(css, ":root:has([data-product='tipping'])")]),
};

describe.each(Object.entries(PRODUCTS))('the %s product colour', (_product, productTokens) => {
  const pair = (foreground: string, background: string) =>
    contrastRatio(
      resolveColour(productTokens, foreground),
      resolveColour(productTokens, background)
    );

  it.each([
    ['main action label', '--product-accent-foreground', '--product-accent', 4.5],
    ['danger action label', '--product-danger-foreground', '--product-danger', 4.5],
    ['focus ring on paper', '--product-ring', '--brand-paper', 3],
    ['focus ring on white', '--product-ring', '--card', 3],
    ['focus ring on stone', '--product-ring', '--brand-stone', 3],
  ])('%s holds', (_role, foreground, background, minimum) => {
    expect(pair(foreground, background)).toBeGreaterThanOrEqual(minimum);
  });

  it('keeps the danger action apart from the main action', () => {
    expect(resolveColour(productTokens, '--product-danger')).not.toBe(
      resolveColour(productTokens, '--product-accent')
    );
  });

  it('draws focus in the product ring', () => {
    expect(resolveColour(productTokens, '--ring')).toBe(
      resolveColour(productTokens, '--product-ring')
    );
  });
});

// Statly home belongs to no product, so its three main buttons carry their own fill (`accent-*`).
it.each(['.accent-trades', '.ground-cobalt .accent-trades', '.accent-fantasy', '.accent-tipping'])(
  '%s keeps its button words readable',
  (selector) => {
    const accent = new Map([...tokens, ...readTokenBlock(css, selector)]);
    expect(
      contrastRatio(
        resolveColour(accent, '--product-accent-foreground'),
        resolveColour(accent, '--product-accent')
      )
    ).toBeGreaterThanOrEqual(4.5);
  }
);

it('keeps LIVE a darker red than primary actions across every product', () => {
  expect(resolveColour(PRODUCTS.fantasy, '--status-live')).not.toBe(
    resolveColour(PRODUCTS.fantasy, '--product')
  );
  expect(resolveColour(PRODUCTS.fantasy, '--product')).toBe(
    resolveColour(PRODUCTS.trades, '--brand-cobalt')
  );
  expect(resolveColour(PRODUCTS.tipping, '--product')).toBe(
    resolveColour(PRODUCTS.trades, '--brand-cobalt')
  );
});

// Result bars (`resultFill`) sit only on white and tint, split by 1px ink gaps; the three fills must
// still differ from each other there.
describe.each(['white', 'tint'] as const)('result bar fills on the %s ground', (ground) => {
  const tokensOnGround = groundTokens(ground);
  const fills = ['--result-win', '--result-loss', '--result-draw'].map((token) =>
    resolveColour(tokensOnGround, token)
  );

  it.each([
    [0, 1],
    [0, 2],
    [1, 2],
  ])('fill %i and fill %i are distinct', (left, right) => {
    expect(fills[left]).not.toBe(fills[right]);
    expect(contrastRatio(fills[left]!, fills[right]!)).toBeGreaterThanOrEqual(1.2);
  });
});

// The paper surface mode on the public trade pages (style guide, "Grounds"): a warm page and quiet
// panels, every other role from :root. Small labels (13px) sit on both, so secondary text needs 5.5.
describe('the paper surface', () => {
  const paper = new Map([...tokens, ...readTokenBlock(css, "[data-surface='paper']")]);
  const onPaper = (foreground: string, background: string) =>
    contrastRatio(resolveColour(paper, foreground), resolveColour(paper, background));

  it.each([
    ['text', '--foreground', '--background', 4.5],
    ['text on a quiet panel', '--foreground', '--muted', 4.5],
    ['card text', '--card-foreground', '--card', 4.5],
    ['secondary text', '--muted-foreground', '--background', 5.5],
    ['secondary text on a quiet panel', '--muted-foreground', '--muted', 5.5],
    ['secondary text on a card', '--muted-foreground', '--card', 5.5],
    ['links and marks', '--primary', '--background', 4.5],
    ['links on a quiet panel', '--primary', '--muted', 4.5],
    ['selected chip label', '--primary-foreground', '--primary', 4.5],
    ['matched-bid words on their chip', '--warning-text', '--muted', 5.5],
    ['focus ring', '--ring', '--background', 3],
    ['focus ring on a quiet panel', '--ring', '--muted', 3],
  ])('%s holds', (_role, foreground, background, minimum) => {
    expect(onPaper(foreground, background)).toBeGreaterThanOrEqual(minimum);
  });

  it('keeps cards white, so club lines measured on white hold', () => {
    expect(resolveColour(paper, '--card')).toBe('#ffffff');
  });

  it.each(CLUBS)('%s square stands out on the paper page and its quiet panels', (club) => {
    const { fill } = clubStyle(club);
    for (const ground of ['--background', '--muted']) {
      const ratio = contrastRatio(fill, resolveColour(paper, ground));
      expect({ ground, ratio: ratio >= 3 }).toEqual({ ground, ratio: true });
    }
  });
});

// Two 11px labels inside `[data-collage]`, which the axe check skips (UI audit 6, 2026-12-01). Each
// needs 4.5:1 on the ground it is painted on, for every club.
describe('small labels in the story collage', () => {
  const collageCss = readFileSync(
    join(process.cwd(), 'src/components/aflStories/storyCollage.css'),
    'utf8'
  );
  const heroCss = readFileSync(
    join(process.cwd(), 'src/components/aflTradesHome/marketHero.css'),
    'utf8'
  );
  const collage = new Map([...tokens, ...readTokenBlock(collageCss, '.sc')]);
  /** One declaration in the first `selector {` rule, or null when that rule does not set it. */
  const declared = (sheet: string, selector: string, property: string) => {
    const start = sheet.indexOf(`${selector} {`);
    if (start < 0) throw new Error(`Missing ${selector} rule.`);
    const body = sheet.slice(start, sheet.indexOf('}', start));
    return new RegExp(`\\n\\s*${property}\\s*:\\s*([^;]+);`).exec(body)?.[1]?.trim() ?? null;
  };
  /** The text colour as painted: the ink over its ground at the label's opacity. */
  const painted = (ink: string, ground: string, opacity: number) => {
    const channel = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
    return `#${[1, 3, 5]
      .map((at) =>
        Math.round(channel(ink, at) * opacity + channel(ground, at) * (1 - opacity))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')}`;
  };

  // The "draft" under a year in a trade page head: the leading club's ink on its colour, or paper on
  // grey when the clubs are level (TradeCollage.tsx).
  it.each([
    ...CLUBS.map((club) => [club, clubStyle(club).ink, clubStyle(club).fill] as const),
    ['level', resolveColour(collage, '--sc-paper'), resolveColour(collage, '--sc-grey')] as const,
  ])('the draft label holds 4.5:1 on %s', (_ground, ink, fill) => {
    const opacity = Number(declared(collageCss, '.tc-stop-year small', 'opacity') ?? 1);
    expect(contrastRatio(painted(ink, fill, opacity), fill)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the labels on the home trade slip readable on its paper', () => {
    const colour = declared(heroCss, '.mh-slip-label', 'color');
    expect(colour, 'the slip label sets its own colour').not.toBeNull();
    // resolveColour throws on a translucent colour such as a color-mix with transparent.
    expect(
      contrastRatio(resolveColour(collage, colour!), resolveColour(collage, '--sc-paper'))
    ).toBeGreaterThanOrEqual(4.5);
  });
});
