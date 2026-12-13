import { describe, expect, it } from 'vitest';

import {
  HALF_MAX,
  MIDLINE,
  behindMarks,
  ribbonHalf,
  seasonX,
  shownMarks,
} from '@/components/aflTradesHome/winsDeckDraw';
import type { WinsDeckPoint } from '@/components/aflTradesHome/winsDeckModel';

/** The deck's chart: a season the winner was behind gets its own mark below the midline. */

const point = (net: number, standing: WinsDeckPoint['standing']): WinsDeckPoint => ({
  mark: '',
  reading: '',
  net,
  value: '',
  standing,
});

describe('the marks for seasons behind', () => {
  const points = [
    point(0, 'level'),
    point(-12.3, 'behind'),
    point(-60, 'behind'),
    point(-0.04, 'level'),
    point(80, 'ahead'),
  ];
  const marks = behindMarks(points, 180.5);

  it('marks only the seasons behind, each at its own season', () => {
    expect(marks.map(({ x }) => x)).toEqual([seasonX(1, 5), seasonX(2, 5)]);
  });

  it('hangs each mark below the midline, deeper for a bigger deficit', () => {
    const [small, big] = marks;
    expect(small!.y).toBeGreaterThan(MIDLINE);
    expect(big!.y).toBeGreaterThan(small!.y);
  });

  it('keeps a small deficit visible', () => {
    const [tiny] = behindMarks([point(-0.1, 'behind')], 180.5);
    expect(tiny!.y - MIDLINE).toBeGreaterThanOrEqual(6);
  });
});

describe('the lead-in before the trade', () => {
  it('never reaches above the biggest net the chart can draw', () => {
    const points = [point(10, 'ahead'), point(40, 'ahead')];
    for (let x = 0; x <= 44; x += 2)
      expect(ribbonHalf(points, 180.5, x)).toBeLessThanOrEqual(HALF_MAX);
  });

  it('meets the first season at the trade', () => {
    const points = [point(90.25, 'ahead'), point(40, 'ahead')];
    expect(ribbonHalf(points, 180.5, seasonX(0, 2))).toBeCloseTo(HALF_MAX / 2);
  });
});

describe('the season marks', () => {
  it('shows every mark while there is room for each', () => {
    expect(shownMarks(8).every(Boolean)).toBe(true);
  });

  it('thins sooner when a phone draws the marks larger', () => {
    expect(shownMarks(8, 60).filter(Boolean).length).toBeLessThan(8);
  });

  it('thins the marks on a long timeline, keeping the trade and the latest season', () => {
    const shown = shownMarks(16);
    expect(shown[0]).toBe(true);
    expect(shown.at(-1)).toBe(true);
    expect(shown.filter(Boolean).length).toBeLessThan(16);
    const at = shown.flatMap((on, k) => (on ? [seasonX(k, 16)] : []));
    at.slice(1).forEach((x, k) => expect(x - at[k]!).toBeGreaterThanOrEqual(34));
  });
});
