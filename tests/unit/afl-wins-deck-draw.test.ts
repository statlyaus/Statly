import { describe, expect, it } from 'vitest';

import { MIDLINE, behindMarks, seasonX } from '@/components/aflTradesHome/winsDeckDraw';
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
