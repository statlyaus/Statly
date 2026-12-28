import { Fragment, useId } from 'react';

import type { AflTradePageBidMatch } from '@/server/aflTradeIntelligence/valuation/realizedTradePageContracts';
import type { AflTradeStory } from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

import './tradeTree.css';

import { TradeTreeKey } from './TradeTreeKey';
import { TradeTreeMarginStrip } from './TradeTreeMarginStrip';
import { TradeTreeRail } from './TradeTreeRail';
import { checkpointText, clubSquare, formatPav } from './tradePageModel';
import { tradeTree, type TradeTree as TreeModel, type TreeLane } from './tradeTreeModel';
import { TradeTreePhone } from './TradeTreePhone';
import { marginPointText, pathText, playerText, valueText } from './tradeTreeText';
import {
  chartGeometry,
  clubLabel,
  columnLabel,
  COMPACT,
  FULL,
  HEAD,
  INK,
  LABEL_SIZE,
  markKinds,
  MUTED,
  PAPER,
  railColours,
  RULE,
  sectionClass,
  widthOf,
  type Geometry,
  type HeldBy,
  type HeldByOf,
  type MarkKind,
  type Layout,
  type Span,
} from './tradeTreeGeometry';
import { HaloLayer, TreeLaneRow } from './TradeTreeLayers';

export type { HeldBy, MarkKind };

/** Starts a sentence: the path and value read after a full stop in the screen-reader list. */
const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function TreeChart({
  story,
  tree,
  layout,
  geometry,
  heldBy,
  hatch,
  className,
}: {
  story: AflTradeStory;
  tree: TreeModel;
  layout: Layout;
  geometry: Geometry;
  heldBy: HeldByOf;
  hatch: string;
  className: string;
}) {
  const { W, TREE_X, BECAME_X } = layout;
  const { columns, scale } = tree;
  const { colX, labelEvery, rows, height, mid, jx, laneRows, branches } = geometry;
  return (
    <svg className={className} aria-hidden="true" viewBox={`0 0 ${W} ${height}`}>
      <defs>
        <pattern
          id={hatch}
          width="5"
          height="5"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width="5" height="5" fill={PAPER} />
          <line x1="0" y1="0" x2="0" y2="5" stroke={INK} strokeWidth="2" />
        </pattern>
        <clipPath id={`${hatch}-reveal`}>
          <rect className="tt-reveal-rect" x="0" y="0" width={W} height={height} />
        </clipPath>
      </defs>
      <HaloLayer
        branches={branches}
        laneRows={laneRows}
        colX={colX}
        heldBy={heldBy}
        hatch={hatch}
      />
      {/* The time axis. */}
      {columns.map((column, at) => {
        const [kicker, year] = columnLabel(column);
        // Every column keeps its rule; its label shows only where labels fit, counted back from
        // the latest so it is always named.
        const labelled = (columns.length - 1 - at) % labelEvery === 0;
        return (
          <g key={`${column.kind}-${column.season}`}>
            <line
              x1={colX(at)}
              y1={HEAD + 6}
              x2={colX(at)}
              y2={height}
              stroke={RULE}
              strokeDasharray="2 4"
            />
            {kicker && labelled ? (
              <text x={colX(at)} y={HEAD - 20} textAnchor="middle" fontSize="14" fill={MUTED}>
                {kicker}
              </text>
            ) : null}
            {labelled ? (
              <text
                x={colX(at)}
                y={HEAD - 4}
                textAnchor="middle"
                fontSize="14"
                fontWeight="600"
                fill={INK}
              >
                {year}
              </text>
            ) : null}
          </g>
        );
      })}
      <text x={BECAME_X} y={HEAD - 4} fontSize="14" fontWeight="600" fill={INK}>
        Player
      </text>
      <text x={W} y={HEAD - 4} textAnchor="end" fontSize="14" fontWeight="600" fill={INK}>
        PAV
      </text>
      <line x1={BECAME_X} y1={HEAD + 4} x2={W} y2={HEAD + 4} stroke={INK} strokeWidth="1" />

      {/* The trade, branching to each club and then to each lane. */}
      {rows.map(({ group, lanes }) => {
        const square = clubSquare(group.clubName);
        const top = lanes[0]!.y;
        const bottom = lanes.at(-1)!.y;
        const groupMid = (top + bottom) / 2;
        const label = clubLabel(group.clubName, layout);
        // A name on two lines starts a line higher, so "received" stays where it was.
        const labelY = groupMid - 17 * (label.length - 1);
        const trunk = Math.min(
          18,
          lanes.reduce((total, { lane }) => total + widthOf(lane.value, scale.top), 0) * 0.6
        );
        return (
          <g key={group.clubId}>
            {/* The club's name in Geist left of the knot, on two lines where one is too short
                    (an abbreviation only where a word will not fit), then "received". The square
                    beside the first line is 14 units, about 12-13px as the chart scales. */}
            <path d={`M0.75 ${labelY - 15.25}h14L0.75 ${labelY - 1.25}Z`} fill={square.main} />
            <path d={`M14.75 ${labelY - 15.25}v14H0.75Z`} fill={square.second} />
            <rect
              x="0.75"
              y={labelY - 15.25}
              width="14"
              height="14"
              fill="none"
              stroke={INK}
              strokeWidth="1"
            />
            {label.map((line, at) => (
              <text
                key={at}
                x="21"
                y={labelY - 2 + 17 * at}
                fontSize={LABEL_SIZE}
                fontWeight="700"
                fill={INK}
                className="tt-svg-label"
              >
                {line}
              </text>
            ))}
            <text x="21" y={labelY - 2 + 17 * label.length} fontSize="14" fill={MUTED}>
              received
            </text>
            <path
              d={`M${TREE_X},${mid} C${TREE_X + 30},${mid} ${jx - 30},${groupMid} ${jx},${groupMid}`}
              fill="none"
              stroke={INK}
              strokeWidth={trunk}
              strokeLinecap="round"
            />
            {branches
              .filter(({ id }) => lanes.some(({ lane }) => lane.asset.transferId === id))
              .map(({ id, pick, w, d }) =>
                pick ? (
                  <g key={id} data-key="pick">
                    <path d={d} fill="none" stroke={INK} strokeWidth="5" />
                    <path d={d} fill="none" stroke={PAPER} strokeWidth="2.6" />
                  </g>
                ) : (
                  <path
                    key={id}
                    data-key="received"
                    d={d}
                    fill="none"
                    stroke={INK}
                    strokeWidth={w}
                  />
                )
              )}
          </g>
        );
      })}
      <circle cx={TREE_X} cy={mid} r="12" fill={INK} />
      <text x={TREE_X} y={mid + 5} textAnchor="middle" fontSize="14" fontWeight="700" fill={PAPER}>
        ⇄
      </text>
      {/* The knot's name heads its column, like the seasons, so the club labels beside the
              knot never meet it. */}
      <text x="0" y={HEAD - 20} fontSize="14" fontWeight="700" fill={INK}>
        The trade
      </text>
      <text x="0" y={HEAD - 4} fontSize="14" fill={MUTED}>
        {story.trade.year} trade period
      </text>

      {/* Each lane through time. */}
      {laneRows.map(({ lane, y: laneY, w, stop }) => (
        <TreeLaneRow
          key={lane.asset.transferId}
          lane={lane}
          y={laneY}
          w={w}
          colX={colX}
          stop={stop}
          heldBy={heldBy(lane)}
          hatch={hatch}
          layout={layout}
        />
      ))}
    </svg>
  );
}

/**
 * `compact` is the trade list's preview: the chart alone, 680 units wide, with no heading, lede, notes
 * or footer (the preview writes its own heading and basis line). The full tree also draws the
 * preview-size chart for tablets (640px to 1023px) and the phone tree below 640px; the list under
 * them is the screen-reader text at every width.
 */
export function TradeTree({
  story,
  bidMatches = [],
  compact = false,
}: {
  story: AflTradeStory;
  /** The trade's matched bids, so a pick spent on one shows why its club could match. */
  bidMatches?: readonly AflTradePageBidMatch[];
  compact?: boolean;
}) {
  const layout = compact ? COMPACT : FULL;
  const { W, LANE_X } = layout;
  const hatch = `tt-hatch-${useId().replace(/[^a-zA-Z0-9_-]/gu, '')}`;
  const tree = tradeTree(story, bidMatches);
  const { groups } = tree;
  const clubIds = new Set(story.trade.clubs.map(({ clubId }) => clubId));
  const heldBy =
    ({ receiverId }: TreeLane) =>
    ({ clubId }: Span): HeldBy =>
      clubId === receiverId ? 'received' : clubIds.has(clubId) ? 'other' : 'away';
  const geometry = chartGeometry(tree, layout);
  const { colX, height, mid, laneRows } = geometry;
  // The margin rail, on the full tree of a two-club trade: who is ahead on the trade's net, in the
  // page's own two-side colours, its zero level with the trade knot.
  const margin = tree.margin;
  // The side rail needs the full tree's width; the preview gets the strip only.
  const rail = compact ? null : margin;
  const colours = railColours(story, margin);
  const laneYs = laneRows.map(({ y: laneY }) => laneY);
  const half = Math.max(mid - Math.min(...laneYs), Math.max(...laneYs) - mid) + 10;
  const kinds = markKinds(laneRows, heldBy);

  const kept = groups
    .map(({ clubName, kept: value }) => `${clubName} kept ${formatPav(value)}`)
    .join(', ');
  const elsewhere = groups.reduce((total, { elsewhere: value }) => total + value, 0);

  return (
    <section
      // The compact tree sits under its host's own heading.
      aria-labelledby={compact ? undefined : 'lineage-title'}
      className={sectionClass(compact, rail !== null)}
    >
      {compact ? null : (
        <>
          <h2 id="lineage-title" className="tt-title">
            Where the trade went
          </h2>
          <p className="tt-lede">
            Every pick and player in the trade, followed to the player it became and his PAV to{' '}
            {checkpointText(story.checkpoint)}. {kept}
            {elsewhere > 0 ? `; ${formatPav(elsewhere)} went to other clubs` : ''}.
          </p>
        </>
      )}
      <TradeTreeKey kinds={kinds} />

      <div className={rail ? 'tt-chart tt-has-rail' : 'tt-chart'}>
        <TreeChart
          story={story}
          tree={tree}
          layout={layout}
          geometry={geometry}
          heldBy={heldBy}
          hatch={hatch}
          className="tt-chart-tree"
        />
        {rail ? (
          <TradeTreeRail
            margin={rail}
            colours={colours}
            height={height}
            mid={mid}
            half={half}
            reveal={rail.points.map(({ column }) => (column < 0 ? LANE_X + 30 : colX(column) + 4))}
            width={W}
          />
        ) : null}
      </div>

      {margin ? (
        <>
          <TradeTreeMarginStrip margin={margin} colours={colours} />
          <TradeTreeMarginStrip margin={margin} colours={colours} width={W} />
        </>
      ) : null}
      {compact ? null : (
        <TreeChart
          story={story}
          tree={tree}
          layout={COMPACT}
          geometry={chartGeometry(tree, COMPACT)}
          heldBy={heldBy}
          hatch={`${hatch}-mid`}
          className="tt-chart-mid"
        />
      )}
      <TradeTreePhone tree={tree} heldBy={heldBy} hatch={`${hatch}-phone`} />
      <ol className="tt-list" aria-label="Every pick and player, and what it became">
        {groups.map((group) => (
          <li key={group.clubId}>
            <h3>
              {group.clubName} received: {formatPav(group.kept)} PAV kept
              {group.elsewhere > 0 ? `, ${formatPav(group.elsewhere)} went elsewhere` : ''}
            </h3>
            <ul>
              {group.lanes.map((lane) => (
                <li key={lane.asset.transferId}>
                  {lane.label}
                  {lane.player && lane.player.name !== lane.label
                    ? ` → ${playerText(lane)}${lane.player.away ? `, at ${lane.player.clubName}` : ''}`
                    : ''}
                  {pathText(lane) ? `. ${sentence(pathText(lane))}` : ''}.{' '}
                  {sentence(valueText(lane))}
                  {lane.value === null ? '' : ' PAV'}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      {margin ? (
        <ol className="tt-list" aria-label="Who was ahead on the trade, over time">
          {margin.points.map((point) => (
            <li key={`${point.label}-${point.column}`}>{marginPointText(point, margin)}</li>
          ))}
        </ol>
      ) : null}
      {compact ? null : (
        <p className="tt-foot">
          PAV (Player Approximate Value) to {checkpointText(story.checkpoint)}: what each player has
          given the club that drafted or traded for him, plus what an open stint is expected to add.
          A pick whose draft is to come is valued at its slot, less the chance it is never used.
          Picks are named as traded; the number drafted at can differ.
        </p>
      )}
    </section>
  );
}
