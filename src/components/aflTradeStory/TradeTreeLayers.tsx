import { Fragment } from 'react';

import type { TreeLane } from './tradeTreeModel';
import { clip, textWidth, valueText } from './tradeTreeText';
import {
  fitNote,
  HALO,
  haloPaint,
  INK,
  laneLabel,
  MUTED,
  PAPER,
  RULE,
  type Branch,
  type HeldBy,
  type HeldByOf,
  type LaneRow,
  type Layout,
  type Span,
} from './tradeTreeGeometry';

export function LaneBars({
  lane,
  y,
  w,
  colX,
  stop,
  heldBy,
  hatch,
  halo = false,
}: {
  lane: TreeLane;
  y: number;
  w: number;
  colX: (at: number) => number;
  stop: number;
  heldBy: (span: Span) => HeldBy;
  hatch: string;
  halo?: boolean;
}) {
  // Received is solid ink; another club's bars carry an ink edge, so the other club in the trade
  // (a grey fill) and a club outside it (hatched) differ from it by more than tone.
  const fillOf = { received: INK, other: RULE, away: `url(#${hatch})` } as const;
  const xOf = (at: number) => colX(at) + (at === lane.onward?.beforeColumn ? -18 : 0);
  return (
    <>
      {lane.spans.map((span, at) => {
        const from = xOf(span.from);
        const next = lane.spans[at + 1];
        const to = Math.min(next ? xOf(next.from) : stop, stop);
        if (to <= from) return null;
        const held = heldBy(span);
        // An edged bar needs room for its grey core: at a thin lane's 3 units the two ink edges meet.
        const h = held === 'other' ? Math.max(w, 7) : w;
        return span.pick ? (
          <rect
            key={span.from}
            data-key="pick"
            x={from}
            y={y - 2.5}
            width={to - from}
            height="5"
            {...(halo ? haloPaint(1.2) : { fill: PAPER, stroke: INK, strokeWidth: 1.2 })}
          />
        ) : (
          <rect
            key={span.from}
            data-key={`${held} bar`}
            x={from}
            y={y - h / 2}
            width={to - from}
            height={h}
            {...(halo
              ? haloPaint(0)
              : {
                  fill: fillOf[held],
                  stroke: held === 'received' ? 'none' : INK,
                  strokeWidth: 1,
                })}
          />
        );
      })}
    </>
  );
}

/** The draft dot, the onward-trade marker, the end cap and their notes. */
export function LaneMarks({
  lane,
  y,
  w,
  colX,
  stop,
  layout,
}: {
  lane: TreeLane;
  y: number;
  w: number;
  colX: (at: number) => number;
  stop: number;
  layout: Layout;
}) {
  const onwardX = lane.onward ? colX(lane.onward.beforeColumn) - 18 : 0;
  const took = lane.player
    ? `; ${lane.player.clubName} took ${lane.player.name}${lane.drafted?.selection ? ` at ${lane.drafted.selection}` : ''}`
    : '';
  const endNote = lane.endReason === 'not_used' ? 'not used' : 'stint ended';
  const onwardNote = lane.onward
    ? fitNote(`traded to ${lane.onward.clubNames.join(', then ')}`, took, layout, onwardX - 11)
    : '';
  return (
    <>
      {lane.drafted ? <circle cx={colX(lane.drafted.column)} cy={y} r="4" fill={INK} /> : null}
      {lane.drafted?.selection && !lane.onward ? (
        <text x={colX(lane.drafted.column) + 8} y={y + w / 2 + 14} fontSize="14" fill={MUTED}>
          drafted at {lane.drafted.selection}
        </text>
      ) : null}
      {lane.onward ? (
        <>
          <g data-key="traded">
            <circle cx={onwardX} cy={y} r="11" fill={PAPER} stroke={INK} strokeWidth="1.5" />
            <text
              x={onwardX}
              y={y + 5}
              textAnchor="middle"
              fontSize="14"
              fontWeight="700"
              fill={INK}
            >
              ⇄
            </text>
          </g>
          {layout.notes ? (
            <text x={onwardX - 11} y={y + Math.max(w / 2, 11) + 16} fontSize="14" fill={MUTED}>
              {onwardNote}
            </text>
          ) : null}
        </>
      ) : null}
      {lane.endColumn !== null ? (
        <>
          <line x1={stop} y1={y - 7} x2={stop} y2={y + 7} stroke={INK} strokeWidth="1.5" />
          {/* Left out where it would meet the lane's label: the Player column says it too. */}
          {layout.notes &&
          stop - 4 - textWidth(endNote) >= layout.LANE_X + laneLabel(lane, layout).width + 12 ? (
            <text x={stop - 4} y={y - 18} textAnchor="end" fontSize="14" fill={MUTED}>
              {endNote}
            </text>
          ) : null}
        </>
      ) : null}
    </>
  );
}

/** The player the lane became, his club, and its PAV. */
export function PlayerCell({ lane, y, layout }: { lane: TreeLane; y: number; layout: Layout }) {
  const { BECAME_X, W } = layout;
  const away = lane.player?.away ?? false;
  const name = lane.player?.name ?? (lane.endReason === 'not_used' ? 'Not used' : 'Value pending');
  const valueSize = lane.value === null ? 15 : 30;
  // The room left of the PAV, which sits level with the name and the club.
  const room = W - valueText(lane).length * valueSize * 0.6 - 12 - BECAME_X;
  const club = lane.player?.clubName ?? '';
  const ended = lane.endReason === 'closed';
  const oneLine = ended && textWidth(`${club}, stint ended`) <= room;
  // A name with no club under it sits level with the lane; "not in yet" shares the name's line.
  const nameY = club ? y - 1 : y + 5;
  const valueY = lane.value === null ? nameY : y + 10;
  return (
    <>
      <text x={BECAME_X} y={nameY} fontSize="14" fontWeight="700" fill={away ? MUTED : INK}>
        {clip(name, room, true)}
      </text>
      <text x={BECAME_X} y={y + 15} fontSize="14" fill={MUTED}>
        {clip(oneLine ? `${club}, stint ended` : club, room)}
      </text>
      {ended && !oneLine ? (
        <text x={BECAME_X} y={y + 31} fontSize="14" fill={MUTED}>
          stint ended
        </text>
      ) : null}
      <text
        x={W}
        y={valueY}
        textAnchor="end"
        fontSize={valueSize}
        fontWeight="600"
        fill={away || lane.value === null ? MUTED : INK}
        className="tt-svg-num"
      >
        {valueText(lane)}
      </text>
    </>
  );
}

/** One asset's lane: its label, its bars and marks, and what it became. */
export function TreeLaneRow({
  lane,
  y,
  w,
  colX,
  stop,
  heldBy,
  hatch,
  layout,
}: {
  lane: TreeLane;
  y: number;
  w: number;
  colX: (at: number) => number;
  stop: number;
  heldBy: (span: Span) => HeldBy;
  hatch: string;
  layout: Layout;
}) {
  const shown = laneLabel(lane, layout);
  return (
    <g className="tt-lane">
      {/* The margin rail's intro opens this part column by column; the player arrives after. */}
      <g clipPath={`url(#${hatch}-reveal)`}>
        <text x={layout.LANE_X} y={y - 18} fontSize="14" fontWeight="600" fill={INK}>
          {shown.label}
          {shown.via ? (
            <tspan fontWeight="400" fill={MUTED}>
              {shown.via}
            </tspan>
          ) : null}
        </text>
        <LaneBars lane={lane} y={y} w={w} colX={colX} stop={stop} heldBy={heldBy} hatch={hatch} />
        <LaneMarks lane={lane} y={y} w={w} colX={colX} stop={stop} layout={layout} />
      </g>
      <g className="tt-player">
        <PlayerCell lane={lane} y={y} layout={layout} />
      </g>
    </g>
  );
}

/** Where each lane is drawn, shared by the chart and its highlighter. */

export function HaloLayer({
  branches,
  laneRows,
  colX,
  heldBy,
  hatch,
}: {
  branches: readonly Branch[];
  laneRows: readonly LaneRow[];
  colX: (at: number) => number;
  heldBy: HeldByOf;
  hatch: string;
}) {
  return (
    <g className="tt-halo" aria-hidden="true">
      {branches.map(({ id, pick, w, d }) => (
        <path
          key={id}
          data-key={pick ? 'pick' : 'received'}
          d={d}
          fill="none"
          stroke={HALO}
          strokeWidth={(pick ? 5 : w) + 12}
          strokeLinecap="round"
        />
      ))}
      {laneRows.map(({ lane, y: laneY, w, stop }) => (
        <Fragment key={lane.asset.transferId}>
          <LaneBars
            lane={lane}
            y={laneY}
            w={w}
            colX={colX}
            stop={stop}
            heldBy={heldBy(lane)}
            hatch={hatch}
            halo
          />
          {lane.onward ? (
            <circle
              data-key="traded"
              cx={colX(lane.onward.beforeColumn) - 18}
              cy={laneY}
              r="17"
              fill={HALO}
            />
          ) : null}
        </Fragment>
      ))}
    </g>
  );
}

/** Where one chart's rows, lanes and branches sit, for one layout. */
