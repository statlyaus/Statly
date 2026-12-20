import type { AflTradeStory } from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';
import { getTeamAbbreviation } from '@/lib/teamLogos';

import { sideStrokes } from './valueLineChart';
import type {
  BidBasis,
  TradeTree as TreeModel,
  TreeColumn,
  TreeLane,
  TreeMargin,
} from './tradeTreeModel';
import { clip, nameLines, textWidth } from './tradeTreeText';

/** Where the chart's parts sit, in SVG units (drawn 1:1 at full width, so 14 units is 14px). */
export interface Layout {
  readonly W: number;
  readonly TREE_X: number;
  /** Lanes start past the branch joint at TREE_X + 60, or the branches double back. */
  readonly LANE_X: number;
  readonly COL_X0: number;
  readonly COL_X1: number;
  readonly BECAME_X: number;
  /**
   * "Traded to …" notes and "not used" or "stint ended" over a lane's end. The compact preview leaves
   * them out: on its shorter lanes they meet the lane labels, and the Player column says how it ended.
   */
  readonly notes: boolean;
}
export const FULL: Layout = {
  W: 1100,
  TREE_X: 150,
  LANE_X: 250,
  COL_X0: 320,
  COL_X1: 810,
  BECAME_X: 860,
  notes: true,
};
/** The trade list's preview panel (owner, 2026-11-22): 680 units, the same 14-unit text. */
export const COMPACT: Layout = {
  W: 680,
  TREE_X: 92,
  LANE_X: 200,
  COL_X0: 230,
  COL_X1: 436,
  BECAME_X: 474,
  notes: false,
};
export const HEAD = 56;
export const ROW = 72;
export const GAP = 36;
export const INK = 'var(--foreground)';
export const MUTED = 'var(--muted-foreground)';
export const PAPER = 'var(--card)';
export const RULE = 'var(--border)';

/**
 * A note that fits under its lane (Geist is about 0.55em a letter at 14 units): the
 * whole note, else without its "took" clause (the Player column names the player), else cut short.
 */
export function fitNote(main: string, extra: string, { BECAME_X }: Layout, from: number): string {
  // Room for a note under a lane, from where it starts to the "Player" column.
  const NOTE_ROOM = BECAME_X - 24 - from;
  const fits = (text: string) => text.length * 14 * 0.55 <= NOTE_ROOM;
  if (fits(main + extra)) return main + extra;
  if (fits(main)) return main;
  return `${main.slice(0, Math.floor(NOTE_ROOM / (14 * 0.55)) - 1)}…`;
}

/**
 * A lane's label as drawn over its start, kept clear of the Player column: the pick and how it
 * came, else the pick alone, else the pick cut short.
 */
export function laneLabel(lane: TreeLane, { LANE_X, BECAME_X }: Layout) {
  const room = BECAME_X - 12 - LANE_X;
  const via = lane.via ? `  ${lane.via}` : '';
  if (textWidth(lane.label, true) + textWidth(via) <= room)
    return { label: lane.label, via, width: textWidth(lane.label, true) + textWidth(via) };
  const label = clip(lane.label, room, true);
  return { label, via: '', width: textWidth(label, true) };
}

/** A club label's size, and the room for it between the left edge and the knot's branches. */
export const LABEL_SIZE = 16;
/**
 * The club's name in the lines it takes left of the branches: one, else two ("Western", "Bulldogs"),
 * else its abbreviation where not even a word fits (the preview-size chart, 92 units to the knot).
 */
export function clubLabel(clubName: string, { TREE_X }: Layout): string[] {
  const lines = nameLines(clubName, TREE_X - 16 - 21, true, LABEL_SIZE);
  return lines.length === 1 && lines[0] !== clubName ? [getTeamAbbreviation(clubName)] : lines;
}

export const columnLabel = ({ kind, season }: TreeColumn) =>
  kind === 'draft' ? ['Draft', `${season}`] : ['', `${season}`];
/** A lane's stroke in the chart: 3px at 0 PAV to 16px at the top of the trade's scale. */
export const widthOf = (value: number | null, top: number) =>
  3 + (13 * Math.max(0, value ?? 0)) / top;

export type Span = TreeLane['spans'][number];

/** Who holds a span: the club that received it, the other club in the trade, or a club outside it. */
export type HeldBy = 'received' | 'other' | 'away';
/** Every kind of mark the key can point at. */
export type MarkKind = HeldBy | 'pick' | 'traded' | BidBasis;

/** The sun copy of a mark that the key lights up: the mark's shape, 6 units wider all round. */
export const HALO = 'var(--warning)';
export const haloPaint = (strokeWidth: number) => ({
  fill: HALO,
  stroke: HALO,
  strokeWidth: strokeWidth + 12,
  strokeLinejoin: 'round' as const,
});

/** The lane's bars: an outline while a pick, then a bar as thick as its PAV. */

export interface LaneRow {
  readonly lane: TreeLane;
  readonly y: number;
  readonly w: number;
  readonly stop: number;
}

/** A branch from a club's joint to one lane. */
export interface Branch {
  readonly id: string;
  readonly pick: boolean;
  readonly w: number;
  readonly d: string;
}

export type HeldByOf = (lane: TreeLane) => (span: Span) => HeldBy;

/** The kinds of mark this trade draws, so the key shows only those. */
export function markKinds(laneRows: readonly LaneRow[], heldBy: HeldByOf): MarkKind[] {
  const kinds = new Set<MarkKind>();
  for (const { lane } of laneRows) {
    for (const span of lane.spans) kinds.add(span.pick ? 'pick' : heldBy(lane)(span));
    if (lane.onward) kinds.add('traded');
    if (lane.bid?.basis) kinds.add(lane.bid.basis);
  }
  return [...kinds];
}

/** The rail's two clubs in the page's own two-side colours (cobalt first by name, then ink). */
export function railColours(story: AflTradeStory, margin: TreeMargin | null) {
  const sides = sideStrokes(story.nets.tradeAlone);
  return {
    upper: (margin && sides?.get(margin.upperId)) ?? 'var(--primary)',
    lower: (margin && sides?.get(margin.lowerId)) ?? 'var(--foreground)',
  };
}

export const sectionClass = (compact: boolean, rail: boolean) =>
  compact ? 'tt tt-compact' : rail ? 'tt tt-wide' : 'tt';

/**
 * The key's highlighter: a sun copy of every mark, drawn under the chart and shown by the
 * stylesheet only for the kind the key points at.
 */

export function chartGeometry(tree: TreeModel, layout: Layout) {
  const { TREE_X, LANE_X, COL_X0, COL_X1 } = layout;
  const { columns, groups, scale } = tree;
  const colX = (at: number) =>
    at < 0
      ? LANE_X
      : columns.length === 1
        ? COL_X0
        : COL_X0 + ((COL_X1 - COL_X0) * at) / (columns.length - 1);
  const endX = COL_X1 + 8;
  // A season label is about 34 units wide at 14 units bold; closer columns label every few.
  const step = columns.length > 1 ? (COL_X1 - COL_X0) / (columns.length - 1) : Infinity;
  const labelEvery = Math.ceil(44 / Math.min(step, 44));

  // Rows: every group's lanes, top to bottom, with a gap between groups.
  // The first lane's label clears the column heads above it.
  const FIRST = HEAD + 56;
  let y = FIRST;
  const rows = groups.map((group) => {
    const lanes = group.lanes.map((lane) => {
      const at = y;
      y += ROW;
      return { lane, y: at };
    });
    y += GAP;
    return { group, lanes };
  });
  const height = y - GAP + 8;
  const mid = (FIRST + height - 8 - ROW) / 2;

  // Every lane once, with where it is drawn; and every branch from a club's joint to a lane.
  const jx = TREE_X + 60;
  const laneRows: LaneRow[] = rows.flatMap(({ lanes }) =>
    lanes.map(({ lane, y: laneY }) => ({
      lane,
      y: laneY,
      w: widthOf(lane.value, scale.top),
      stop: lane.endColumn === null ? endX : colX(lane.endColumn),
    }))
  );
  const branches: Branch[] = rows.flatMap(({ lanes }) => {
    const groupMid = (lanes[0]!.y + lanes.at(-1)!.y) / 2;
    return lanes.map(({ lane, y: laneY }) => ({
      id: lane.asset.transferId,
      pick: lane.spans[0]!.pick,
      w: widthOf(lane.value, scale.top),
      d: `M${jx},${groupMid} C${jx + 22},${groupMid} ${LANE_X - 22},${laneY} ${LANE_X},${laneY}`,
    }));
  });
  return { colX, endX, labelEvery, rows, height, mid, jx, laneRows, branches };
}

export type Geometry = ReturnType<typeof chartGeometry>;

/** The tree as a chart: the trade's knot, a branch per club, a lane per asset, then the players. */
