import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// The Fantasy and Tipping mastheads reuse the home MCG drawing in their own colours (style guide,
// "Product colours"). Each copy must be the original with only its colours and comment changed.
const read = (name: string) => readFileSync(join(process.cwd(), 'public/brand', name), 'utf8');
// Each file keeps its one comment on its own line; drop that line and compare the drawing.
const withoutComment = (svg: string) =>
  svg
    .split('\n')
    .filter((line) => !line.startsWith('<!--'))
    .join('\n');
const original = withoutComment(read('masthead-mcg.svg'));

describe('product masthead drawings', () => {
  it('Fantasy swaps the cobalt fills for brand red', () => {
    expect(withoutComment(read('masthead-mcg-red.svg'))).toBe(
      original.replaceAll('fill="#1a2cff"', 'fill="#c81e1e"')
    );
  });

  it('Tipping swaps the fills for sun and the outline for ink', () => {
    expect(withoutComment(read('masthead-mcg-sun.svg'))).toBe(
      original
        .replaceAll('fill="#1a2cff"', 'fill="#ffc247"')
        .replace('stroke="#ffc247"', 'stroke="#111111"')
    );
  });
});
