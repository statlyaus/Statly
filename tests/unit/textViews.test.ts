import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

// Apple's "Text views" guidance, applied to the web: text follows the reader's text size setting
// (the web's Dynamic Type), never drops below the style guide's 11px floor, and a field on a touch
// screen reads at 16px so iOS does not zoom into it. docs/product/style-guide.md, "Type".

const SRC = join(__dirname, '../../src');
const FLOOR_PX = 11;
/** The share card is a fixed 1200 by 630 image drawn by Satori, not text a reader resizes. */
const IMAGES = new Set(['components/aflTradeStory/TradeShareCard.tsx']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

function textSizeProblems(source: string, css: boolean): string[] {
  const sizes = css
    ? [...source.matchAll(/\bfont(?:-size)?\s*:[^;{}]*;/g)].map(([declaration]) => declaration)
    : [
        ...source.matchAll(
          /text-\[[^\]]+\]|\[--[\w-]*size:[^\]]*\]|fontSize:\s*(?:\d[\d.]*|'[^']*'|"[^"]*")/g
        ),
      ].map(([size]) => size);
  return sizes.flatMap((size) => {
    const flat = size.replace(/\s+/g, ' ');
    if (/\dpx/.test(flat) || /fontSize:\s*\d/.test(flat)) return [`fixed px size: ${flat}`];
    const small = [...flat.matchAll(/([\d.]+)rem/g)].find(([, rem]) => Number(rem) * 16 < FLOOR_PX);
    return small ? [`under ${FLOOR_PX}px: ${flat}`] : [];
  });
}

describe('text views', () => {
  it('flags px text sizes and sizes under the floor', () => {
    expect(
      textSizeProblems(
        `<p className="text-[11px]" /> <p className="text-[0.6875rem]" /> <p className="text-[0.5rem]" />
         <p style={{ fontSize: 15 }} /> <p style={{ fontSize: '0.9375rem' }} />
         <p style={{ fontSize: 'clamp(40px, 4vw, 3rem)' }} /> <p className="text-muted-foreground" />`,
        false
      )
    ).toHaveLength(4);
    expect(
      textSizeProblems('.a { font-size: 15px; } .b { font: 600 0.875rem var(--f); }', true)
    ).toHaveLength(1);
  });

  it('every text size in src follows the reader and holds the 11px floor', () => {
    const problems = sourceFiles(SRC)
      .filter((path) => !IMAGES.has(relative(SRC, path)))
      .flatMap((path) =>
        textSizeProblems(readFileSync(path, 'utf8'), path.endsWith('.css')).map(
          (problem) => `${relative(SRC, path)}: ${problem}`
        )
      );

    expect(problems).toEqual([]);
  });

  it('reads fields at 1rem on touch screens so iOS does not zoom into them', () => {
    const css = readFileSync(join(SRC, 'index.css'), 'utf8');
    const rule = css.match(
      /@media \(pointer: coarse\) \{[^@]*?textarea,\s*select[^{]*\{\s*([^}]*)\}/
    );

    expect(rule?.[1].trim()).toBe('font-size: 1rem;');
  });
});
