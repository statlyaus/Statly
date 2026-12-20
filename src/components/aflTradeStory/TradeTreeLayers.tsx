import { Fragment } from 'react';

import type { TreeLane } from './tradeTreeModel';
import {
  BID_BASIS,
  bidPickText,
  clip,
  nameLines,
  playerText,
  textWidth,
  valueText,
} from './tradeTreeText';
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

/**
 * How far left of its column the onward-trade ring sits: further when a bid ring shares the column,
 * so the two never meet.
 */
export const onwardGap = (lane: TreeLane) =>
  lane.bid?.basis && lane.bid.column === lane.onward?.beforeColumn ? 26 : 18;

/**
 * Where a pick was spent matching a bid: a ring like the onward-trade marker's, with A, FS or NG for
 * why the club could match (a plain ring when the reason is not known).
 */
export function BidMark({
  bid,
  x,
  y,
  r = 11,
}: {
  bid: NonNullable<TreeLane['bid']>;
  x: number;
  y: number;
  r?: number;
}) {
  const mark = bid.basis ? BID_BASIS[bid.basis].mark : '';
  // Never under 11 units: two letters fill the ring, one sits larger.
  const size = mark.length > 1 ? 11 : 13;
  return (
    <g data-key={bid.basis ?? undefined}>
      <circle cx={x} cy={y} r={r} fill={PAPER} stroke={INK} strokeWidth="1.5" />
      <text
        x={x}
        y={y + size * 0.36}
        textAnchor="middle"
        fontSize={size}
        fontWeight="700"
        fill={INK}
      >
        {mark}
      </text>
    </g>
  );
}

/** The draft dot, the bid ring, the onward-trade marker, the end cap and their notes. */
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
  const onwardX = lane.onward ? colX(lane.onward.beforeColumn) - onwardGap(lane) : 0;
  const took = lane.player
    ? `; ${lane.player.clubName} took ${playerText(lane)}${lane.drafted?.selection ? ` at ${lane.drafted.selection}` : ''}`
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
      {/* A bid whose reason is not known keeps the plain draft dot: a ring with no letter says nothing. */}
      {lane.bid?.basis ? <BidMark bid={lane.bid} x={colX(lane.bid.column)} y={y} /> : null}
      {lane.bid && !lane.bid.basis ? (
        <circle cx={colX(lane.bid.column)} cy={y} r="4" fill={INK} />
      ) : null}
      {lane.bid?.selection && !lane.onward ? (
        <text
          x={colX(lane.bid.column) - 11}
          y={y + Math.max(w / 2, 11) + 16}
          fontSize="14"
          fill={MUTED}
        >
          matched bid at {lane.bid.selection}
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

/** The gap between two lines of the Player column. */
const LINE = 16;

/**
 * The lines under the player: his club, then "stint ended" when his stint there is over, on the
 * club's line where it fits. A club too long for the column takes a second line unless "stint ended"
 * needs it, then it is cut short: never more than two lines, so a lane stays clear of the next.
 */
function clubLines(club: string, ended: boolean, room: number): string[] {
  if (!club) return [];
  if (ended && textWidth(`${club}, stint ended`) <= room) return [`${club}, stint ended`];
  if (ended) return [clip(club, room), 'stint ended'];
  return nameLines(club, room);
}

/**
 * The player the lane became, his club, and its PAV. A name too long for the column takes a second
 * line above rather than being cut short.
 */
export function PlayerCell({ lane, y, layout }: { lane: TreeLane; y: number; layout: Layout }) {
  const { BECAME_X, W } = layout;
  const away = lane.player?.away ?? false;
  const name = playerText(lane) ?? (lane.endReason === 'not_used' ? 'Not used' : 'Value pending');
  const valueSize = lane.value === null ? 15 : 30;
  // The room left of the PAV, which sits level with the name and the club.
  const room = W - valueText(lane).length * valueSize * 0.6 - 12 - BECAME_X;
  // At the receiving club, "academy pick" stands in for the club; away, the club is named and the
  // ring alone says why it was a bid, so the line is never cut short.
  const club = (!away && bidPickText(lane)) || (lane.player?.clubName ?? '');
  const names = nameLines(name, room, true);
  const under = clubLines(club, lane.endReason === 'closed', room);
  // A name with no club under it sits level with the lane; a second line of name goes above it.
  // "not in yet" shares the name's first line.
  const nameY = (club ? y - 1 : y + 5) - LINE * (names.length - 1);
  const valueY = lane.value === null ? nameY : y + 10;
  return (
    <>
      {names.map((line, at) => (
        <text
          key={`name-${at}`}
          x={BECAME_X}
          y={nameY + LINE * at}
          fontSize="14"
          fontWeight="700"
          fill={away ? MUTED : INK}
        >
          {line}
        </text>
      ))}
      {under.map((line, at) => (
        <text key={`club-${at}`} x={BECAME_X} y={y + 15 + LINE * at} fontSize="14" fill={MUTED}>
          {line}
        </text>
      ))}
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
          {lane.bid?.basis ? (
            <circle
              data-key={lane.bid.basis}
              cx={colX(lane.bid.column)}
              cy={laneY}
              r="17"
              fill={HALO}
            />
          ) : null}
          {lane.onward ? (
            <circle
              data-key="traded"
              cx={colX(lane.onward.beforeColumn) - onwardGap(lane)}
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
