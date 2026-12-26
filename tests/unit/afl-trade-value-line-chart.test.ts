import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { readRootTokens, readTokenBlock, resolveColour } from '../../Scripts/design/contrast.mjs';

import { contrastRatio } from '@/components/aflTradeStory/tradePageModel';
import {
  CHART_THEME,
  checkpointName,
  lineStroke,
  nearestCheckpoint,
  SIDE_STROKES,
  valueLineChart,
  valueLineTakeaway,
} from '@/components/aflTradeStory/valueLineChart';
import type {
  AflTradeStoryNetPoint,
  AflTradeStoryTradeNet,
} from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

/** The geometry of the private trade page's "This trade over time" chart (#789 step 7). */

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

/** Checkpoints of a 2019 trade: the trade, its draft, then each season end and one later draft. */
const CHECKPOINTS: AflTradeStoryNetPoint['checkpoint'][] = [
  { kind: 'trade', season: 2019 },
  { kind: 'draft', season: 2019 },
  { kind: 'season_end', season: 2020 },
  { kind: 'draft', season: 2020 },
  { kind: 'season_end', season: 2021 },
  { kind: 'season_end', season: 2022 },
  { kind: 'season_end', season: 2023 },
  { kind: 'season_end', season: 2024 },
  { kind: 'season_end', season: 2025 },
  { kind: 'season_end', season: 2026 },
];

function net(clubName: string, nets: readonly number[], pendingAt: number[] = []) {
  const line = nets.map((value, at) => ({
    checkpoint: CHECKPOINTS[at]!,
    net: value,
    pendingCount: pendingAt.includes(at) ? 1 : 0,
  }));
  const last = line.at(-1)!;
  return {
    clubId: `club:${clubName}`,
    clubName,
    net: last.net,
    pendingCount: last.pendingCount,
    pending: [],
    atTrade: { net: line[0]!.net, pendingCount: line[0]!.pendingCount, pending: [] },
    line,
  } satisfies AflTradeStoryTradeNet;
}

/** A two-club trade: each club's line mirrors the other's. */
function pair(left: string, right: string, nets: readonly number[], pendingAt: number[] = []) {
  return [
    net(left, nets, pendingAt),
    net(
      right,
      nets.map((value) => -value),
      pendingAt
    ),
  ];
}

const RISING = [22.7, 29.8, 30.7, 22.2, 29.7, 13.8, 27.0, -3.2, -41.4, -55.0];

describe('value line chart: words', () => {
  it('names each checkpoint for the readout and the table', () => {
    expect(CHECKPOINTS.slice(0, 3).map(checkpointName)).toEqual([
      'At the trade, 2019',
      '2019 draft',
      'End of 2020',
    ]);
  });

  it('leads with who is ahead at the latest checkpoint, by how much, in PAV', () => {
    expect(valueLineTakeaway(pair('Geelong', 'GWS', RISING))).toBe(
      'GWS are ahead at the end of 2026, with a net of +55.0 PAV.'
    );
    // A value not in yet at the latest checkpoint: no club is named (owner, 2026-12-26).
    expect(valueLineTakeaway(pair('Geelong', 'GWS', RISING, [9]))).toBe(
      'It is too early to call who is ahead, because a value is not in yet.'
    );
    expect(
      valueLineTakeaway([
        net('Brisbane', [...RISING.slice(0, -1), 69.3]),
        net('West Coast', [...RISING.slice(0, -1), -3.5]),
        net('Fremantle', [...RISING.slice(0, -1), -65.8]),
      ])
    ).toBe('Brisbane are furthest ahead at the end of 2026, with a net of +69.3 PAV.');
    // Level to one decimal, as the readout shows it.
    expect(valueLineTakeaway(pair('Geelong', 'GWS', [...RISING.slice(0, -1), 0.04]))).toBe(
      'The clubs are level at the end of 2026.'
    );
    // Two of three clubs level at the top: the third is behind, so the clubs are not all level.
    expect(
      valueLineTakeaway([net('Brisbane', [5]), net('Carlton', [5]), net('Fremantle', [-10])])
    ).toBe('Brisbane and Carlton are level at the top at the trade.');
    // Before a season end, the latest checkpoint is the trade or a draft.
    expect(valueLineTakeaway(pair('Geelong', 'GWS', [3, 12]))).toBe(
      'Geelong are ahead at the 2019 draft, with a net of +12.0 PAV.'
    );
    expect(valueLineTakeaway(pair('Geelong', 'GWS', [-3]))).toBe(
      'GWS are ahead at the trade, with a net of +3.0 PAV.'
    );
  });
});

describe('value line chart: colours', () => {
  it('draws every club at 3:1 or better on the chart surface', () => {
    for (const club of CLUBS)
      expect(contrastRatio(lineStroke(club), CHART_THEME.surface), club).toBeGreaterThanOrEqual(3);
  });

  it('keeps the chart theme in step with the paper surface', () => {
    // The chart sits on a card: the paper surface keeps --card white, so every club line measured
    // against CHART_THEME.surface still reaches 3:1 on the page.
    const css = readFileSync(join(__dirname, '../../src/index.css'), 'utf8');
    const root = readRootTokens();
    const paper = new Map([...root, ...readTokenBlock(css, "[data-surface='paper']")]);
    expect(resolveColour(paper, '--card')).toBe(CHART_THEME.surface);
  });

  it('dashes a club whose line looks like an earlier club’s', () => {
    const chart = valueLineChart(
      [net('Collingwood', RISING), net('St Kilda', RISING), net('Essendon', RISING)],
      720
    );
    // Collingwood, St Kilda and Essendon are all black. Each dashed line gets its own pattern.
    expect(chart.series.map(({ dash }) => dash)).toEqual([null, '6 4', '2 3']);
  });

  it('draws a two-club trade as its two sides: cobalt first by name, ink the other', () => {
    // Order in the story and who leads never change a side: Richmond is listed first and leads.
    const chart = valueLineChart(pair('Richmond', 'Carlton', RISING), 720);
    expect(chart.series.map(({ clubName, stroke, dash }) => [clubName, stroke, dash])).toEqual([
      ['Richmond', SIDE_STROKES[1], null],
      ['Carlton', SIDE_STROKES[0], null],
    ]);
    // Two black guernseys would otherwise need a dash; as sides they are cobalt and ink.
    const black = valueLineChart(pair('Collingwood', 'St Kilda', RISING), 720);
    expect(black.series.map(({ stroke, dash }) => [stroke, dash])).toEqual([
      [SIDE_STROKES[0], null],
      [SIDE_STROKES[1], null],
    ]);
  });

  it('keeps guernsey lines on trades of three or more clubs', () => {
    const chart = valueLineChart(
      [net('Geelong', RISING), net('Gold Coast', RISING), net('Sydney', RISING)],
      720
    );
    expect(chart.series.map(({ stroke }) => stroke)).toEqual(
      ['Geelong', 'Gold Coast', 'Sydney'].map(lineStroke)
    );
  });
});

describe('value line chart: geometry', () => {
  const chart = valueLineChart(pair('Geelong', 'GWS', RISING), 720);

  it('is symmetric about zero, with clean ticks that hold the largest net', () => {
    expect(chart.yTicks.map(({ value }) => value)).toEqual([60, 40, 20, 0, -20, -40, -60]);
    expect(chart.yTicks.map(({ label }) => label)).toEqual([
      '+60',
      '+40',
      '+20',
      '0',
      '−20',
      '−40',
      '−60',
    ]);
    const zero = chart.yTicks.find(({ value }) => value === 0)!;
    expect(zero.y).toBeCloseTo((chart.plot.top + chart.plot.bottom) / 2, 9);
  });

  it('steps the y-axis by 1, 2, 2.5 or 5 times a power of ten, at least 5, never far past the data', () => {
    for (let largest = 0; largest <= 600; largest += 0.7) {
      const ticks = valueLineChart(pair('Geelong', 'GWS', [largest]), 720).yTicks;
      const values = ticks.map(({ value }) => value);
      const step = values[0]! - values[1]!;
      const mantissa = step / 10 ** Math.floor(Math.log10(step));
      expect([1, 2, 2.5, 5], `${largest}: step ${step}`).toContain(mantissa);
      expect(step, `${largest}`).toBeGreaterThanOrEqual(5);
      expect([5, 7], `${largest}`).toContain(ticks.length);
      expect(values[0], `${largest}`).toBeGreaterThanOrEqual(largest);
      // The data fills at least half of each side of the axis once it is past the smallest scale.
      if (largest > 10) expect(largest / values[0]!, `${largest}`).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('places one point per checkpoint per club, a mirror for each two-club pair', () => {
    expect(chart.xs).toHaveLength(CHECKPOINTS.length);
    expect(chart.xs[0]).toBe(chart.plot.left);
    expect(chart.xs.at(-1)).toBe(chart.plot.right);
    const [geelong, gws] = chart.series;
    geelong!.points.forEach((point, at) =>
      expect(point.y + gws!.points[at]!.y).toBeCloseTo(chart.plot.top + chart.plot.bottom, 9)
    );
    expect(geelong!.path.startsWith(`M${chart.plot.left} `)).toBe(true);
  });

  it('marks a point hollow where its net leaves out a value not in yet', () => {
    const pending = valueLineChart(pair('Geelong', 'GWS', RISING, [0, 1]), 720);
    expect(pending.series[0]!.points.map(({ pending: hollow }) => hollow).slice(0, 3)).toEqual([
      true,
      true,
      false,
    ]);
    expect(pending.endLabels.map(({ text }) => text)).toEqual(['GWS +55.0', 'GEE −55.0']);
  });

  it('labels the latest checkpoint and the trade first, then what fits, never overlapping', () => {
    for (const width of [300, 480, 720, 1100]) {
      const labels = valueLineChart(pair('Geelong', 'GWS', RISING), width).xLabels;
      expect(labels[0]!.label, `${width}px`).toBe('Trade');
      expect(labels.at(-1)!.label, `${width}px`).toBe('2026');
      labels.slice(1).forEach((label, at) => {
        const previous = labels[at]!;
        const halfWidths = ((label.label.length + previous.label.length) * 7) / 2;
        expect(label.x - previous.x, `${width}px`).toBeGreaterThanOrEqual(halfWidths + 8);
      });
    }
    expect(valueLineChart(pair('Geelong', 'GWS', RISING), 1100).xLabels).toHaveLength(10);
    expect(valueLineChart(pair('Geelong', 'GWS', RISING), 300).xLabels.length).toBeLessThan(10);
  });

  it('names the year on every draft label, so no two x-axis labels read the same', () => {
    const labels = valueLineChart(pair('Geelong', 'GWS', RISING), 1100).xLabels.map(
      ({ label }) => label
    );
    expect(labels.filter((label) => label.includes('draft'))).toEqual(['2019 draft', '2020 draft']);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('keeps every end label, nudged apart so none overlap', () => {
    const level = valueLineChart(pair('Geelong', 'GWS', [...RISING.slice(0, -1), 0.2]), 720);
    expect(level.endLabels.map(({ text }) => text)).toEqual(['GEE +0.2', 'GWS −0.2']);
    const three = valueLineChart(
      [
        net('Brisbane', [...RISING.slice(0, -1), 69.3]),
        net('West Coast', [...RISING.slice(0, -1), -3.5]),
        net('Fremantle', [...RISING.slice(0, -1), -65.8]),
      ],
      720
    );
    expect(three.endLabels.map(({ text }) => text)).toEqual(['BRI +69.3', 'WC −3.5', 'FRE −65.8']);
    // Four clubs ending together at the bottom of the scale: all four stay, inside the plot.
    const crowded = valueLineChart(
      [
        net('Adelaide', [60, -58]),
        net('Brisbane', [-20, -59]),
        net('Carlton', [-20, -60]),
        net('Sydney', [-20, -60]),
      ],
      720
    );
    for (const chart of [level, three, crowded]) {
      expect(chart.endLabels).toHaveLength(chart.series.length);
      chart.endLabels.slice(1).forEach((label, at) => {
        expect(label.y - chart.endLabels[at]!.y).toBeGreaterThanOrEqual(14);
      });
      for (const { y } of chart.endLabels) {
        expect(y).toBeGreaterThanOrEqual(chart.plot.top);
        expect(y).toBeLessThanOrEqual(chart.plot.bottom);
      }
    }
    // A label that has room stays level with its line's end.
    expect(three.endLabels.map(({ y }) => y)).toEqual(
      three.series.map(({ points }) => points.at(-1)!.y)
    );
  });

  it('refuses clubs whose lines have different checkpoints', () => {
    const [geelong, gws] = pair('Geelong', 'GWS', RISING);
    expect(() => valueLineChart([geelong!, { ...gws!, line: gws!.line.slice(1) }], 720)).toThrow(
      /same checkpoints/u
    );
  });

  it('finds the checkpoint nearest the pointer', () => {
    expect(nearestCheckpoint(chart.xs, 0)).toBe(0);
    expect(nearestCheckpoint(chart.xs, chart.xs[3]! + 4)).toBe(3);
    expect(nearestCheckpoint(chart.xs, 10_000)).toBe(CHECKPOINTS.length - 1);
  });
});

describe('value line chart: end labels', () => {
  it('leaves room for the longest end label inside the chart', () => {
    for (const nets of [RISING, [...RISING.slice(0, -1), -207.8]]) {
      const chart = valueLineChart(pair('Western Bulldogs', 'GWS', nets, [nets.length - 1]), 324);
      for (const label of chart.endLabels)
        expect(chart.endLabelX + label.text.length * 7, label.text).toBeLessThanOrEqual(324);
    }
  });

  it('stands two pixels further off a hollow marker, whose ring is wider than a filled one', () => {
    const gap = (pendingAt: number[]) => {
      const chart = valueLineChart(pair('Geelong', 'GWS', RISING, pendingAt), 720);
      return chart.endLabelX - chart.plot.right;
    };
    expect(gap([])).toBe(8);
    expect(gap([RISING.length - 1])).toBe(10);
  });
});
