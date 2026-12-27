'use client';

import { useCallback, useEffect, useRef } from 'react';

import {
  ARRIVE,
  INTRO_MS,
  ease,
  linearAt,
  marginAt,
  marginInk,
  marginText,
  railTop,
  whoText,
} from './marginMotion';
import type { TreeMargin, TreeMarginPoint } from './tradeTreeModel';
import {
  canAnimate,
  hidePlayers,
  showPlayers,
  treeParts,
  type RailColours,
} from './tradeTreeRailMotion';

/**
 * The margin rail (owner, 2026-11-28, layout A): a line beside the tree's PAV column whose knob sits
 * at who is ahead on the trade's net, up for the upper club and down for the lower, zero level with
 * the trade knot. From 1440px only, where the tree card is wide enough to keep its text at 11px or
 * more. The server draws the final state; on the first view the client plays the trade season by
 * season, opening the lanes column by column, then fades the players in.
 */

/** The rail's own width in the tree's units, beside the tree's 1100. */
export const RAIL_W = 260;
const X = 196;
const KR = 12;

/** The line, wrapping round the knob's right side so the knob sits clear of it. */
function railPath(cy: number, top: number, bottom: number) {
  const cx = X - 8;
  const g = KR + 5;
  const reach = g + 14;
  const out = cx + g + 6;
  return `M${X},${top} L${X},${cy - reach} C${X},${cy - reach + 8} ${out},${cy - g} ${out},${cy} C${out},${cy + g} ${X},${cy + reach - 8} ${X},${cy + reach} L${X},${bottom}`;
}

export function TradeTreeRail({
  margin,
  colours,
  height,
  mid,
  half,
  reveal,
  width,
}: {
  margin: TreeMargin;
  colours: RailColours;
  /** The tree's own height and zero line, in its units, so the rail's rows line up with it. */
  height: number;
  mid: number;
  half: number;
  /** For each margin point, how far along the tree the lanes have got by then. */
  reveal: readonly number[];
  /** The tree's width in its units, where the lanes' reveal ends. */
  width: number;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const line = useRef<SVGPathElement>(null);
  const knob = useRef<SVGCircleElement>(null);
  const dot = useRef<SVGCircleElement>(null);
  const who = useRef<SVGTextElement>(null);
  const big = useRef<SVGTextElement>(null);
  const when = useRef<SVGTextElement>(null);
  const ticks = useRef<(SVGGElement | null)[]>([]);
  const frame = useRef(0);
  const timers = useRef<number[]>([]);
  const countFrames = useRef(new Set<number>());

  const values = margin.points.map(({ value }) => value);
  const last = margin.points.at(-1)!;
  const top = railTop(margin.points);
  const y = useCallback(
    (value: number) => mid - (Math.max(-top, Math.min(top, value)) / top) * half,
    [mid, half, top]
  );
  const railTopY = mid - half - 40;
  const railBottomY = mid + half + 40;
  const scale = [top, top / 2, 0, -top / 2, -top];
  // A tick the knob passes over steps aside, so the bend never runs through its label.
  const tickHidden = (tick: number, cy: number) => Math.abs(y(tick) - cy) < 30;

  const draw = useCallback(
    (value: number, point: TreeMarginPoint) => {
      const cy = y(value);
      const ink = marginInk(value, point, colours);
      line.current?.setAttribute('d', railPath(cy, railTopY, railBottomY));
      knob.current?.setAttribute('cy', String(cy));
      dot.current?.setAttribute('cy', String(cy));
      dot.current?.setAttribute('fill', ink);
      if (who.current) {
        who.current.setAttribute('y', String(cy - 16));
        who.current.setAttribute('fill', ink);
        who.current.textContent = whoText(value, point, margin);
      }
      if (big.current) {
        big.current.setAttribute('y', String(cy + 6));
        big.current.setAttribute('fill', ink);
        big.current.textContent = marginText(value, point.pendingCount);
      }
      if (when.current) {
        when.current.setAttribute('y', String(cy + 24));
        when.current.textContent = point.label;
      }
      ticks.current.forEach((tick, at) => {
        if (tick) tick.style.opacity = tickHidden(scale[at]!, cy) ? '0' : '1';
      });
    },
    // scale and tickHidden follow from y and top.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [y, railTopY, railBottomY, colours, margin.upper, margin.lower, top]
  );

  const play = useCallback(() => {
    const root = holder.current?.closest('.tt');
    if (!root) return;
    const { clip, players } = treeParts(root);
    cancelAnimationFrame(frame.current);
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current = [];
    countFrames.current.forEach((id) => cancelAnimationFrame(id));
    countFrames.current.clear();
    hidePlayers(players);
    let started: number | null = null;
    let arrived = false;
    const tick = (now: number) => {
      started ??= now;
      const q = Math.min(1, (now - started) / INTRO_MS);
      const at = ease(q) * (values.length - 1);
      draw(q < 1 ? marginAt(values, at) : last.value, margin.points[Math.round(at)]!);
      clip?.setAttribute('width', String(q < 1 ? linearAt(reveal, at) : width));
      if (!arrived && q > ARRIVE) {
        arrived = true;
        timers.current = showPlayers(players, countFrames.current);
      }
      if (q < 1) frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }, [draw, last.value, margin.points, reveal, values, width]);

  // Plays once, the first time the tree comes into view; a tree already in view at load keeps its
  // drawn final state, so nothing jumps.
  useEffect(() => {
    const root = holder.current?.closest('.tt');
    const chart = root?.querySelector('.tt-chart');
    if (!root || !chart) return;
    if (!canAnimate('(min-width: 1440px)')) return;
    const box = chart.getBoundingClientRect();
    if (box.top < window.innerHeight && box.bottom > 0) return;
    const { clip, players } = treeParts(root);
    hidePlayers(players);
    clip?.setAttribute('width', String(reveal[0] ?? 0));
    draw(values[0] ?? 0, margin.points[0]!);
    // Plays once the chart's top third is on screen, however tall the chart.
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some(({ isIntersecting }) => isIntersecting)) return;
        observer.disconnect();
        play();
      },
      { rootMargin: '0px 0px -33% 0px' }
    );
    const activeCountFrames = countFrames.current;
    observer.observe(chart);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current = [];
      activeCountFrames.forEach((id) => cancelAnimationFrame(id));
      activeCountFrames.clear();
    };
    // Once per page view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cy = y(last.value);
  const ink = marginInk(last.value, last, colours);
  // The rail's two ends say which way each club is ahead, or only name them when it cannot be called.
  const end = last.tooEarly ? '' : ' ahead';
  return (
    <div ref={holder} className="tt-rail">
      <svg aria-hidden="true" viewBox={`0 0 ${RAIL_W} ${height}`}>
        <text
          x={RAIL_W - 4}
          y={railTopY - 10}
          textAnchor="end"
          fontSize="14"
          fontWeight="700"
          fill={colours.upper}
        >
          {margin.upper}
          {end}
        </text>
        <text
          x={RAIL_W - 4}
          y={railBottomY + 22}
          textAnchor="end"
          fontSize="14"
          fontWeight="700"
          fill={colours.lower}
        >
          {margin.lower}
          {end}
        </text>
        {/* The scale's unit, over its column of values. */}
        <text
          data-unit=""
          x={X + 22}
          y={railTopY + 22}
          fontSize="14"
          fontWeight="700"
          fill="var(--muted-foreground)"
        >
          PAV
        </text>
        {scale.map((tick, at) => (
          <g
            key={tick}
            ref={(node) => {
              ticks.current[at] = node;
            }}
            style={{ opacity: tickHidden(tick, cy) ? 0 : 1, transition: 'opacity 0.15s' }}
          >
            <line
              x1={X + 6}
              x2={X + (tick === 0 ? 18 : 12)}
              y1={y(tick)}
              y2={y(tick)}
              stroke="var(--border)"
              strokeWidth="1.5"
            />
            <text x={X + 22} y={y(tick) + 5} fontSize="14" fill="var(--muted-foreground)">
              {tick === 0 ? '0' : Math.abs(tick)}
            </text>
          </g>
        ))}
        <path
          ref={line}
          d={railPath(cy, railTopY, railBottomY)}
          fill="none"
          stroke="var(--foreground)"
          strokeWidth="2"
        />
        <circle
          ref={knob}
          cx={X - 8}
          cy={cy}
          r={KR}
          fill="var(--warning)"
          stroke="var(--foreground)"
          strokeWidth="2"
        />
        <circle ref={dot} cx={X - 8} cy={cy} r="4" fill={ink} />
        <text
          ref={who}
          x={X - 34}
          y={cy - 16}
          textAnchor="end"
          fontSize="14"
          fontWeight="700"
          fill={ink}
        >
          {whoText(last.value, last, margin)}
        </text>
        <text
          ref={big}
          x={X - 34}
          y={cy + 6}
          textAnchor="end"
          fontSize="22"
          fontWeight="900"
          fill={ink}
          className="tt-svg-num"
        >
          {marginText(last.value, last.pendingCount)}
        </text>
        <text
          ref={when}
          x={X - 34}
          y={cy + 24}
          textAnchor="end"
          fontSize="14"
          fill="var(--muted-foreground)"
        >
          {last.label}
        </text>
      </svg>
      <button type="button" className="tt-replay" onClick={play}>
        Play the trade again
      </button>
    </div>
  );
}
