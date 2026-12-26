import type {
  AflTradeStory,
  AflTradeStoryTradeNet,
} from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

import { clubStyle, contrastRatio, formatSigned, netText, tooEarlyToCall } from './tradePageModel';

/**
 * The geometry of the "This trade over time" chart (value-line method step 7,
 * statlyaus/Statly#789): each club's net on one trade at every checkpoint, from the story's lines.
 * Pure, so the client chart only draws what this returns.
 */

type Checkpoint = AflTradeStory['checkpoint'];

/**
 * The chart's card (`--card`, white on the paper surface) and an ink for a club with no colour at 3:1
 * on it. Club lines are measured against this surface.
 */
export const CHART_THEME = { surface: '#ffffff', ink: '#0b0b0b' } as const;

/** WCAG 1.4.11: a line must reach 3:1 against the surface it is drawn on. */
const GRAPHIC_CONTRAST = 3;

export const CHART_HEIGHT = 240;
/** The right margin holds the end labels, so it grows with the longest one. */
const MARGIN = { left: 44, top: 16, bottom: 30, endLabelPadding: 4 };
/**
 * The gap between a line's end and its label. A hollow marker's ring is 2px wider than a filled one's
 * colour, so its label stands 2px further off and both show the same 4px of air.
 */
const END_LABEL_OFFSET = 8;
const HOLLOW_RING = 2;
/** Axis and end labels are 12px; this is a generous average glyph width for fitting them. */
const GLYPH = 7;
const LABEL_GAP = 8;
const END_LABEL_SPACING = 14;

/** "At the trade, 2019", "2020 draft", "End of 2021". */
export function checkpointName({ kind, season }: Checkpoint): string {
  if (kind === 'trade') return `At the trade, ${season}`;
  return kind === 'draft' ? `${season} draft` : `End of ${season}`;
}

/** "at the trade", "at the 2020 draft", "at the end of 2021": a checkpoint inside a sentence. */
function checkpointPhrase({ kind, season }: Checkpoint): string {
  if (kind === 'trade') return 'at the trade';
  return kind === 'draft' ? `at the ${season} draft` : `at the end of ${season}`;
}

/**
 * The chart's one-line takeaway, from each club's latest net: who is ahead and by how much, in PAV.
 * Level when the top two read the same to one decimal, as the readout shows them; no club is named
 * while a value is not in yet.
 */
export function valueLineTakeaway(nets: readonly AflTradeStoryTradeNet[]): string {
  if (tooEarlyToCall(nets))
    return 'It is too early to call who is ahead, because a value is not in yet.';
  const latest = nets.map((net) => ({ clubName: net.clubName, point: net.line.at(-1)! }));
  const [first, second] = [...latest].sort((left, right) => right.point.net - left.point.net) as [
    (typeof latest)[number],
    (typeof latest)[number] | undefined,
  ];
  const when = checkpointPhrase(first.point.checkpoint);
  const shown = (value: number) => Number(value.toFixed(1));
  if (second && shown(first.point.net) === shown(second.point.net))
    return nets.length > 2
      ? `${first.clubName} and ${second.clubName} are level at the top ${when}.`
      : `The clubs are level ${when}.`;
  const ahead = nets.length > 2 ? 'are furthest ahead' : 'are ahead';
  return `${first.clubName} ${ahead} ${when}, with a net of ${netText(first.point)} PAV.`;
}

/**
 * The x-axis label: "Trade", the season, or the draft with its year ("2020 draft"), so a trade that
 * spans several drafts never shows two labels that read the same.
 */
const axisLabel = ({ kind, season }: Checkpoint) =>
  kind === 'trade' ? 'Trade' : kind === 'draft' ? `${season} draft` : String(season);

/**
 * A club's line colour on one surface: its guernsey's main colour, else its trim, else the page ink
 * when neither reaches 3:1 (identity then rides on the end label and the readout).
 */
export function lineStroke(clubName: string): string {
  const { surface, ink } = CHART_THEME;
  const { fill, trim } = clubStyle(clubName);
  return [fill, trim].find((colour) => contrastRatio(colour, surface) >= GRAPHIC_CONTRAST) ?? ink;
}

function channels(hex: string): number[] {
  return [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
}

/**
 * The two sides of a two-club trade (style guide, "Two sides"): cobalt for the club first by name,
 * ink for the other, never by who leads. Trades of three or four clubs keep their guernsey lines
 * (owner, 2026-11-20).
 */
export const SIDE_STROKES = ['var(--primary)', 'var(--foreground)'] as const;

/** Each club's side stroke on a two-club trade, else null. */
export function sideStrokes(
  nets: readonly AflTradeStoryTradeNet[]
): ReadonlyMap<string, string> | null {
  if (nets.length !== 2) return null;
  const byName = [...nets].sort((left, right) => left.clubName.localeCompare(right.clubName, 'en'));
  return new Map(byName.map((net, at) => [net.clubId, SIDE_STROKES[at]!]));
}

/** Two strokes a reader could mistake for each other. */
const alike = (left: string, right: string) =>
  Math.hypot(...channels(left).map((value, at) => value - channels(right)[at]!)) < 80;

/** 5, 10, 20, 25, 50, 100, ...: the smallest clean step at or above `value`, never under 5. */
function niceStep(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value));
  const factor = [1, 2, 2.5, 5, 10].find((step) => step * power >= value)!;
  return Math.max(5, factor * power);
}

/**
 * The y-axis scale: two or three clean steps each side of zero, whichever reaches `largest` with the
 * lower top (two on a tie), so the lines fill the plot without 6, 12, 18 ticks.
 */
function yScale(largest: number): { step: number; steps: number } {
  const [best] = [2, 3]
    .map((steps) => ({ step: niceStep(largest / steps), steps }))
    .sort((left, right) => left.step * left.steps - right.step * right.steps);
  return best!;
}

/** Dash patterns for clubs whose colour looks like an earlier club's, so no two lines match. */
const DASHES = ['6 4', '2 3', '10 3 2 3'];

export interface ValueLineSeries {
  readonly clubId: string;
  readonly clubName: string;
  readonly stroke: string;
  /** A dash pattern when its colour is too close to an earlier club's. */
  readonly dash: string | null;
  readonly path: string;
  readonly points: readonly { readonly x: number; readonly y: number; readonly pending: boolean }[];
}

export interface ValueLineChart {
  readonly width: number;
  readonly height: number;
  readonly plot: {
    readonly left: number;
    readonly right: number;
    readonly top: number;
    readonly bottom: number;
  };
  readonly checkpoints: readonly Checkpoint[];
  readonly xs: readonly number[];
  readonly yTicks: readonly {
    readonly y: number;
    readonly value: number;
    readonly label: string;
  }[];
  readonly xLabels: readonly { readonly x: number; readonly label: string }[];
  readonly series: readonly ValueLineSeries[];
  /** Where every end label starts. */
  readonly endLabelX: number;
  /**
   * Each club's latest net beside its line's end, every club's kept: one that would overlap another
   * is moved just far enough up or down to clear it.
   */
  readonly endLabels: readonly {
    readonly clubId: string;
    readonly y: number;
    readonly text: string;
  }[];
}

/** Every club's net on this trade at every checkpoint, laid out for a chart `width` pixels wide. */
export function valueLineChart(
  nets: readonly AflTradeStoryTradeNet[],
  width: number
): ValueLineChart {
  const checkpoints = nets[0]?.line.map(({ checkpoint }) => checkpoint) ?? [];
  if (checkpoints.length === 0 || nets.some(({ line }) => line.length !== checkpoints.length))
    throw new Error('Every club of a trade needs a net at the same checkpoints.');

  const endText = (net: AflTradeStoryTradeNet) =>
    `${clubStyle(net.clubName).abbreviation} ${netText(net.line.at(-1)!)}`;
  const longest = Math.max(...nets.map((net) => endText(net).length));
  const offset =
    END_LABEL_OFFSET + (nets.some(({ line }) => line.at(-1)!.pendingCount > 0) ? HOLLOW_RING : 0);
  const plot = {
    left: MARGIN.left,
    right: width - offset - longest * GLYPH - MARGIN.endLabelPadding,
    top: MARGIN.top,
    bottom: CHART_HEIGHT - MARGIN.bottom,
  };
  const spacing = checkpoints.length > 1 ? (plot.right - plot.left) / (checkpoints.length - 1) : 0;
  const xs = checkpoints.map((_, at) =>
    checkpoints.length > 1 ? plot.left + at * spacing : (plot.left + plot.right) / 2
  );

  // Symmetric about zero, so above the middle line is always ahead.
  const largest = Math.max(...nets.flatMap(({ line }) => line.map(({ net }) => Math.abs(net))));
  const { step, steps } = yScale(largest);
  const top = steps * step;
  const y = (value: number) => plot.top + ((top - value) / (2 * top)) * (plot.bottom - plot.top);
  const multiples = Array.from({ length: 2 * steps + 1 }, (_, at) => steps - at);
  const yTicks = multiples.map((multiple) => {
    const value = multiple * step;
    return { y: y(value), value, label: value === 0 ? '0' : formatSigned(value, 0) };
  });

  // The latest checkpoint and the trade first, then season ends, then drafts, as room allows.
  const priority = (at: number) =>
    at === checkpoints.length - 1
      ? 0
      : at === 0
        ? 1
        : checkpoints[at]!.kind === 'season_end'
          ? 2
          : 3;
  const kept: { x: number; label: string; from: number; to: number }[] = [];
  for (const at of checkpoints.map((_, index) => index).sort((l, r) => priority(l) - priority(r))) {
    const label = axisLabel(checkpoints[at]!);
    const half = (label.length * GLYPH) / 2;
    const from = xs[at]! - half;
    const to = xs[at]! + half;
    if (kept.every((other) => to + LABEL_GAP <= other.from || from >= other.to + LABEL_GAP))
      kept.push({ x: xs[at]!, label, from, to });
  }
  const xLabels = kept.sort((l, r) => l.x - r.x).map(({ x, label }) => ({ x, label }));

  const sides = sideStrokes(nets);
  const strokes: string[] = [];
  let dashes = 0;
  const series = nets.map((net): ValueLineSeries => {
    const side = sides?.get(net.clubId);
    const stroke = side ?? lineStroke(net.clubName);
    const dash =
      !side && strokes.some((other) => alike(other, stroke))
        ? DASHES[dashes++ % DASHES.length]!
        : null;
    strokes.push(stroke);
    const points = net.line.map((point, at) => ({
      x: xs[at]!,
      y: y(point.net),
      pending: point.pendingCount > 0,
    }));
    return {
      clubId: net.clubId,
      clubName: net.clubName,
      stroke,
      dash,
      path: points.map(({ x, y: py }, at) => `${at === 0 ? 'M' : 'L'}${x} ${py}`).join(' '),
      points,
    };
  });

  const ends = nets
    .map((net) => ({
      clubId: net.clubId,
      y: y(net.line.at(-1)!.net),
      text: endText(net),
    }))
    .sort((left, right) => left.y - right.y);
  // Every line keeps its direct label: crowded labels are pushed down apart, then back up from the
  // plot's bottom edge if that pushed them past it.
  for (let at = 1; at < ends.length; at++)
    ends[at]!.y = Math.max(ends[at]!.y, ends[at - 1]!.y + END_LABEL_SPACING);
  for (let at = ends.length - 1; at >= 0; at--)
    ends[at]!.y = Math.min(
      ends[at]!.y,
      at === ends.length - 1 ? plot.bottom : ends[at + 1]!.y - END_LABEL_SPACING
    );

  return {
    width,
    height: CHART_HEIGHT,
    plot,
    checkpoints,
    xs,
    yTicks,
    xLabels,
    series,
    endLabelX: plot.right + offset,
    endLabels: ends,
  };
}

/** The checkpoint nearest a pointer `x` pixels from the chart's left edge. */
export function nearestCheckpoint(xs: readonly number[], x: number): number {
  return xs.reduce(
    (best, candidate, at) => (Math.abs(candidate - x) < Math.abs(xs[best]! - x) ? at : best),
    0
  );
}
