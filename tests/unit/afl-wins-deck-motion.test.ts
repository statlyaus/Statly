import { describe, expect, it } from 'vitest';

import {
  cardFades,
  deckLayout,
  hoverTarget,
  springTo,
} from '@/components/aflTradesHome/winsDeckMotion';

/** The deal deck's Dock-like motion: where the focus goes, how it gets there, and how wide cards get. */

const spans = [
  { left: 0, right: 400, width: 400 },
  { left: 412, right: 560, width: 148 },
  { left: 572, right: 660, width: 88 },
];

describe('the deal deck motion', () => {
  it('keeps the card under the pointer until the pointer is well into the next one', () => {
    // 20px past the open card's edge is still that card; 40px past is the next.
    expect(hoverTarget(spans, 420, 0, 0).hovered).toBe(0);
    expect(hoverTarget(spans, 440, 0, 0).hovered).toBe(1);
    // In a gap with nothing hovered, it stays on the chosen card, leaning towards the pointer.
    expect(hoverTarget(spans, 406, null, 2)).toEqual({
      hovered: null,
      target: expect.closeTo((2 + 0.5 - 0.15) / 3, 6),
    });
  });

  it('leans the focus towards the side of the card the pointer is on', () => {
    expect(hoverTarget(spans, 390, 0, 0).target).toBeGreaterThan(0.5 / 3);
    expect(hoverTarget(spans, 10, 0, 0).target).toBeLessThan(0.5 / 3);
  });

  it('eases to its target without overshooting', () => {
    let state: readonly [number, number] = [0, 0];
    const path: number[] = [];
    for (let frame = 0; frame < 120; frame++) {
      state = springTo(state[0], state[1], 1, 1 / 60, 4.2);
      path.push(state[0]);
    }
    expect(Math.max(...path)).toBeLessThanOrEqual(1);
    expect(path.at(-1)).toBeGreaterThan(0.99);
    // Gentle: after a tenth of a second it has covered well under half the way.
    expect(path[5]).toBeLessThan(0.3);
  });

  it('gives the focused card the most room and shows its panel only when it is wide enough', () => {
    const layout = deckLayout(2.5 / 6, 6, 1012);
    const widest = layout.widths.indexOf(Math.max(...layout.widths));
    expect(widest).toBe(2);
    expect(layout.widths.reduce((sum, width) => sum + width, 0)).toBeCloseTo(1012, 6);
    expect(cardFades(layout.widths[2]!, layout.open).shown).toBe(1);
    expect(cardFades(layout.widths[0]!, layout.open)).toEqual({ shown: 0, face: 1 });
  });
});
